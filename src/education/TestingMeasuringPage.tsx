import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getRenderingEngine } from "@cornerstonejs/core";
import * as csTools from "@cornerstonejs/tools";
import { jsPDF } from "jspdf";

import { handleFileUpload } from "../viewer/DCMloader/loadFromFileUtils";
import { activateTool } from "../viewer/DCMviewer/ToolService";
import {
  buildSeriesIndex,
  pickDefaultSeries,
  sortSeriesImageIds,
  type SeriesRecord,
} from "../viewer/study/studyManager";

import TestingHelpModal from "./TestingHelpModal";
import TestingMeasuringToolbar from "./TestingMeasuringToolbar";

import TestingLeftPanel, { testingBtnClassName } from "./testing/core/TestingLeftPanel";
import TestingViewer from "./testing/core/TestingViewer";
import { useDatasetLoader } from "./testing/core/useDatasetLoader";
import { useTestingHelpModal } from "./testing/core/useTestingHelpModal";

import { MEASURING_TEST, MEASURING_TEST_CONFIG } from "./testing/measuring/measuringConfig";
import { MEASURING_VOLUME_TOOLGROUP, useMeasuringToolset } from "./testing/measuring/MeasuringToolset";
import type { MeasurementCandidate } from "./testing/measuring/measuringCandidate";
import MeasuringHintPanel from "./testing/measuring/MeasuringHintPanel";
import MeasuringResultPanel from "./testing/measuring/MeasuringResultPanel";
import { formatPoint, normalDiffDeg, originDiffMm, readMprPlanes } from "./testing/measuring/mpr";
import { useMeasuringSession, type StepResult } from "./testing/measuring/useMeasuringSession";
import { useAuth } from "../auth/AuthContext";
import { useAttemptReporter } from "./testing/useAttemptReporter";

import {
  clearReferences,
  downloadReferencesJson,
  importReferencesJsonFile,
  loadReferences,
  type ReferenceMap,
} from "./measuringTest/measuringTestStorage";

const card =
  "rounded-2xl border border-white/10 bg-white/[0.04] shadow-lg shadow-black/30";
const field =
  "w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-zinc-100 outline-none focus:ring-2 focus:ring-white/10";

function getInitialResults(): Record<string, StepResult> {
  const out: Record<string, StepResult> = {};
  for (const c of MEASURING_TEST_CONFIG.cases) {
    for (const t of c.tasks) {
      out[`${c.caseId}:${t.taskId}`] = { status: "todo", tries: 0 };
    }
  }
  return out;
}

export default function TestingMeasuringPage() {
  const [stepIndex, setStepIndex] = useState<number>(0);
  const activeCase = MEASURING_TEST_CONFIG.cases[stepIndex];
  const activeTask = activeCase.tasks[0];

  const dataset = useDatasetLoader({
    caseAssetPath: activeCase.assetPath,
    caseIdForFilename: activeCase.caseId,
  });
  const toolset = useMeasuringToolset();

  const [refs, setRefs] = useState<ReferenceMap>({});
  const [results, setResults] = useState<Record<string, StepResult>>(getInitialResults());

  const [imageIds, setImageIds] = useState<string[]>([]);
  const [seriesList, setSeriesList] = useState<SeriesRecord[]>([]);
  const [selectedSeries, setSelectedSeries] = useState<SeriesRecord | null>(null);

  const [pickedFilesCount, setPickedFilesCount] = useState<number>(0);
  const [isPickingFiles, setIsPickingFiles] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acceptedTolerance, setAcceptedTolerance] = useState<number>(activeTask.tolerance);
  const [acceptedLocationToleranceMm, setAcceptedLocationToleranceMm] = useState<number>(activeTask.locationToleranceMm ?? 0);

  const [viewerResetSignal, setViewerResetSignal] = useState(0);

  const [taskStarted, setTaskStarted] = useState(false);
  const [renderingEngineId, setRenderingEngineId] = useState<string | undefined>(undefined);

  const pendingAutoLoadStepRef = useRef<number | null>(null);
  const { role } = useAuth();
  const author = useMemo(() => role === "PROFESSOR", [role]);

  const isLoading = dataset.status === "loading" || isPickingFiles;

  const stepKey = `${activeCase.caseId}:${activeTask.taskId}`;
  const stepResult = results[stepKey] ?? { status: "todo", tries: 0 };

  const refForActive = refs?.[activeCase.caseId]?.[activeTask.taskId];
  const effectiveTolerance =
    typeof refForActive?.acceptedTolerance === "number"
      ? refForActive.acceptedTolerance
      : activeTask.tolerance;
  const effectiveLocationToleranceMm =
    typeof refForActive?.acceptedLocationToleranceMm === "number"
      ? refForActive.acceptedLocationToleranceMm
      : activeTask.locationToleranceMm;

  const openResultRef = useRef<() => void>(() => {});
  const getMprPlanes = useCallback(() => {
    return readMprPlanes(renderingEngineId, toolset.viewports as any);
  }, [renderingEngineId, toolset.viewports]);

  const captureViewportCanvas = (viewportId: string) => {
    try {
      const engine = getRenderingEngine(renderingEngineId ?? toolset.renderingEngineId);
      if (!engine) return null;
      const vp: any = engine.getViewport(viewportId);
      if (!vp) return null;
      const baseCanvas: HTMLCanvasElement | null =
        vp?.canvas ?? vp?.getCanvas?.() ?? vp?.element?.querySelector?.("canvas") ?? null;
      if (!baseCanvas) return null;

      const canvas = document.createElement("canvas");
      canvas.width = baseCanvas.width;
      canvas.height = baseCanvas.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(baseCanvas, 0, 0);
      return { canvas, viewport: vp as any };
    } catch {
      return null;
    }
  };

  const drawOverlay = (
    ctx: CanvasRenderingContext2D,
    viewport: any,
    pointsWorld: number[][] | undefined,
    color: string
  ) => {
    if (!pointsWorld?.length || !viewport?.worldToCanvas) return;
    const pointsCanvas = pointsWorld
      .map((p) => viewport.worldToCanvas(p))
      .filter((p: any) => Array.isArray(p) && p.length >= 2);
    if (pointsCanvas.length < 2) return;

    ctx.save();
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(pointsCanvas[0][0], pointsCanvas[0][1]);
    for (let i = 1; i < pointsCanvas.length; i += 1) {
      ctx.lineTo(pointsCanvas[i][0], pointsCanvas[i][1]);
    }
    if (pointsCanvas.length > 2) ctx.closePath();
    ctx.stroke();

    for (const p of pointsCanvas) {
      ctx.beginPath();
      ctx.arc(p[0], p[1], 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  const exportResultsPdf = () => {
    const ref = refForActive;
    const cand = submittedCandidate;
    if (!ref || !cand) return;

    const diff =
      typeof ref.value === "number" && typeof cand.value === "number"
        ? Math.abs(ref.value - cand.value)
        : null;

    const doc = new jsPDF({ unit: "pt", format: "a4" });
    let y = 48;
    const left = 40;
    const pageHeight = doc.internal.pageSize.getHeight();

    const ensureSpace = (needed: number) => {
      if (y + needed <= pageHeight - 48) return;
      doc.addPage();
      y = 48;
    };
    const line = (label: string, value: string) => {
      ensureSpace(14);
      doc.text(`${label}:`, left, y);
      doc.text(value, left + 120, y);
      y += 12;
    };

    doc.setFontSize(16);
    doc.text("Measuring Test Result", left, y);
    y += 18;
    doc.setFontSize(10);

    line("Test", MEASURING_TEST.testId);
    line("Case", activeCase.caseId);
    line("Task", `${activeTask.taskId} - ${activeTask.title}`);
    line("Result", stepResult.passed ? "OK" : "FAIL");
    if (stepResult.message) line("Message", stepResult.message);

    y += 6;
    line("Tool", cand.toolKey ?? "n/a");
    line("Value", `${cand.value?.toFixed?.(2) ?? "n/a"} ${cand.unit ?? ""}`);
    line("Reference", `${ref.value?.toFixed?.(2) ?? "n/a"} ${ref.unit ?? ""}`);
    line(
      "Diff",
      diff !== null ? `${diff.toFixed(2)} ${cand.unit ?? ""} (tol ${activeTask.tolerance} ${activeTask.unit})` : "n/a"
    );
    line("Viewport", cand.viewportId ?? ref.viewportId ?? "n/a");

    const refMpr = ref.mprPlanes ?? [];
    const candMpr = (cand as any)?.mprPlanes ?? [];
    if (refMpr.length || candMpr.length) {
      y += 8;
      ensureSpace(20);
      doc.setFontSize(12);
      doc.text("MPR roviny", left, y);
      y += 14;
      doc.setFontSize(10);

      const planeMap = (arr: any[]) => {
        const map = new Map<string, { origin: number[] | null; normal: number[] | null }>();
        arr.forEach((p) => map.set(p.viewportId, { origin: p.origin, normal: p.normal }));
        return map;
      };

      const refMap = planeMap(refMpr as any[]);
      const candMap = planeMap(candMpr as any[]);
      const ids = ["CT_AXIAL", "CT_SAGITTAL", "CT_CORONAL"];
      for (const id of ids) {
        const r = refMap.get(id);
        const c = candMap.get(id);
        const oDiff = originDiffMm(r?.origin ?? null, c?.origin ?? null);
        const nDiff = normalDiffDeg(r?.normal ?? null, c?.normal ?? null);
        line(`${id} origin`, formatPoint(c?.origin ?? null));
        line(`${id} normal`, formatPoint(c?.normal ?? null));
        line(
          `${id} diff`,
          `${oDiff !== null ? oDiff.toFixed(2) + " mm" : "n/a"}, ${nDiff !== null ? nDiff.toFixed(2) + "°" : "n/a"}`
        );
      }
    }

    const viewportId =
      cand.viewportId ??
      ref.viewportId ??
      (toolset.viewports.find((vp: any) => vp.id !== "VOLUME_3D")?.id ?? "CT_AXIAL");

    const capture = viewportId ? captureViewportCanvas(viewportId) : null;
    if (capture?.canvas && capture.viewport) {
      const ctx = capture.canvas.getContext("2d");
      if (ctx) {
        drawOverlay(ctx, capture.viewport, cand.pointsWorld, "rgb(16, 185, 129)");
        drawOverlay(ctx, capture.viewport, ref.pointsWorld, "rgb(245, 158, 11)");
      }

      const dataUrl = capture.canvas.toDataURL("image/png");
      const pageWidth = doc.internal.pageSize.getWidth();
      const maxWidth = pageWidth - left * 2;
      const img = new Image();

      img.onload = () => {
        const ratio = img.width / img.height || 1;
        const imgWidth = Math.min(maxWidth, img.width);
        const imgHeight = imgWidth / ratio;
        ensureSpace(imgHeight + 10);
        doc.addImage(dataUrl, "PNG", left, y, imgWidth, imgHeight);
        doc.save(`measuring_${activeCase.caseId}_${activeTask.taskId}.pdf`);
      };

      img.onerror = () => {
        doc.save(`measuring_${activeCase.caseId}_${activeTask.taskId}.pdf`);
      };

      img.src = dataUrl;
      return;
    }

    doc.save(`measuring_${activeCase.caseId}_${activeTask.taskId}.pdf`);
  };

  const {
    candidate,
    submittedCandidate,
    hasAnnotations,
    saveRef,
    submit,
    onMeasurementChange,
    setCandidate,
    setSubmittedCandidate,
    setHasAnnotations,
  } = useMeasuringSession({
    test: MEASURING_TEST,
    activeCaseId: activeCase.caseId,
    activeTaskId: activeTask.taskId,
    activeTask,
    author,
    stepKey,
    setResults,
    setRefs,
    onError: setError,
    onOpenResult: () => openResultRef.current(),
    getMprPlanes,
  });

  const { isSubmitting, submitError } = useAttemptReporter({
    testId: MEASURING_TEST.testId,
    stepKey,
    activeCaseId: activeCase.caseId,
    activeTaskId: activeTask.taskId,
    stepResult,
    results,
  });

  const uiError = error ?? dataset.error ?? submitError ?? null;

  useEffect(() => {
    setRefs(loadReferences(MEASURING_TEST));
  }, []);

  useEffect(() => {
    setAcceptedTolerance(effectiveTolerance);
    setAcceptedLocationToleranceMm(effectiveLocationToleranceMm ?? 0);
  }, [effectiveLocationToleranceMm, effectiveTolerance, stepKey]);

  useEffect(() => {
    dataset.reset();
    setError(null);
    setPickedFilesCount(0);
    setImageIds([]);
    setSeriesList([]);
    setSelectedSeries(null);
    setTaskStarted(false);
    setCandidate(null);
    setSubmittedCandidate(null);
    setHasAnnotations(false);

    if (pendingAutoLoadStepRef.current === stepIndex) {
      pendingAutoLoadStepRef.current = null;
      void dataset.load();
    }
  }, [dataset.load, dataset.reset, stepIndex]);

  useEffect(() => {
    if (!dataset.imageIds.length) {
      setImageIds([]);
      setSeriesList([]);
      setSelectedSeries(null);
      return;
    }

    const index = buildSeriesIndex(dataset.imageIds);
    setSeriesList(index);

    const best = pickDefaultSeries(index);
    setSelectedSeries(best);

    if (best) setImageIds(sortSeriesImageIds(best));
    else setImageIds(dataset.imageIds);

    setTaskStarted(false);
    setCandidate(null);
    setSubmittedCandidate(null);
    setHasAnnotations(false);
  }, [dataset.imageIds]);


  const loadCaseDataset = async () => {
    setError(null);
    setViewerResetSignal((n) => n + 1);
    dataset.reset();
    await dataset.load();
  };

  const requestStep = (idx: number) => {
    if (idx < 0 || idx >= MEASURING_TEST_CONFIG.cases.length) return;
    setViewerResetSignal((n) => n + 1);
    dataset.reset();
    pendingAutoLoadStepRef.current = idx;
    setStepIndex(idx);
  };

  const goPrev = () => requestStep(stepIndex - 1);
  const goNext = () => requestStep(stepIndex + 1);

  const onPickFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    setPickedFilesCount(files.length);
    setError(null);
    setIsPickingFiles(true);

    try {
      const all: string[] = [];
      for (const f of files) {
        const ids = await handleFileUpload(f);
        all.push(...ids);
      }

      const index = buildSeriesIndex(all);
      setSeriesList(index);

      const best = pickDefaultSeries(index);
      setSelectedSeries(best);

      if (best) setImageIds(sortSeriesImageIds(best));
      else setImageIds(all);

      setTaskStarted(false);
      setCandidate(null);
      setSubmittedCandidate(null);
    } catch (e: any) {
      setError(e?.message ?? "Chyba pri nahratí súborov.");
    } finally {
      setIsPickingFiles(false);
    }
  };

  const onSelectSeries = (seriesInstanceUid: string) => {
    const s = seriesList.find((x) => x.seriesInstanceUid === seriesInstanceUid) ?? null;
    setSelectedSeries(s);

    if (s) setImageIds(sortSeriesImageIds(s));
    else setImageIds([]);

    setCandidate(null);
    setTaskStarted(false);
    setSubmittedCandidate(null);
    setHasAnnotations(false);
  };

  const readAllAnnotations = (): any[] => {
    try {
      const state = (csTools as any)?.annotation?.state;
      if (!state) return [];
      if (typeof state.getAllAnnotations === "function") {
        const res = state.getAllAnnotations();
        return Array.isArray(res) ? res : [];
      }
      if (typeof state.getAnnotations === "function") {
        const res = state.getAnnotations();
        if (Array.isArray(res)) return res;
        if (res && typeof res === "object") {
          const values = Object.values(res) as any[];
          const flat = typeof values.flat === "function" ? values.flat() : values.reduce((a, v) => a.concat(v), []);
          return flat.filter(Boolean);
        }
      }
    } catch {
      // ignore
    }
    return [];
  };

  const getAnnotationToolKey = (ann: any): string => {
    return (
      ann?.metadata?.toolName ??
      ann?.toolName ??
      ann?.metadata?.toolType ??
      ""
    ).toString();
  };

  const readMeasurementAnnotations = (): any[] => {
    const all = readAllAnnotations();
    return all.filter((ann) => {
      const toolKey = getAnnotationToolKey(ann);
      return toolKey !== "MprLines";
    });
  };

  const refreshHasAnnotations = () => {
    const all = readMeasurementAnnotations();
    setHasAnnotations(all.length > 0);
    return all;
  };

  const resetCurrentTaskState = () => {
    setTaskStarted(false);
    setCandidate(null);
    setSubmittedCandidate(null);
    setError(null);
    setResults((prev) => ({
      ...prev,
      [stepKey]: { status: "todo", tries: 0 },
    }));
  };

  const onResetAll = () => {
    const ok = window.confirm(
      "Naozaj chceš resetovať? Vymaže sa celé meranie a nastavenia z tejto úlohy."
    );
    if (!ok) return;

    try {
      (csTools as any)?.annotation?.state?.removeAllAnnotations?.();
    } catch {
      // ignore
    }

    setViewerResetSignal((n) => n + 1);
    activateTool(MEASURING_VOLUME_TOOLGROUP.toolGroupId, "Pan");
    help.closeHelp();
    resetCurrentTaskState();
    setHasAnnotations(false);
  };

  const buildCandidateFromAnnotation = (annotation: any): MeasurementCandidate | null => {
    try {
      const detail = {
        annotation,
        annotationUID: annotation?.annotationUID,
        toolName: annotation?.metadata?.toolName,
        viewportId: annotation?.metadata?.viewportId,
      };
      return toolset.extractCandidate(detail);
    } catch {
      return null;
    }
  };

  const onUndoLast = () => {
    const all = readMeasurementAnnotations();
    if (!all.length) return;

    const last = all[all.length - 1];
    const uid = last?.annotationUID ?? last?.uid ?? last?.id;
    const state = (csTools as any)?.annotation?.state;

    try {
      if (uid && typeof state?.removeAnnotation === "function") {
        state.removeAnnotation(uid);
      } else if (uid && typeof state?.removeAnnotationByUID === "function") {
        state.removeAnnotationByUID(uid);
      }
    } catch {
      // ignore
    }

    const remaining = refreshHasAnnotations();
    if (!remaining.length) {
      setCandidate(null);
      return;
    }

    if (candidate?.annotationUID === uid) {
      const next = buildCandidateFromAnnotation(remaining[remaining.length - 1]);
      setCandidate(next);
    }
  };

  const startTask = () => {
    setTaskStarted(true);
    setCandidate(null);
    setError(null);
    setResults((prev) => ({
      ...prev,
      [stepKey]: { ...stepResult, status: "inProgress", message: undefined },
    }));
    activateTool(MEASURING_VOLUME_TOOLGROUP.toolGroupId, activeTask.toolKey);
  };

  const helpSection = "rounded-xl border border-white/10 bg-black/20 p-3";

  const resultCandidate = submittedCandidate as (MeasurementCandidate & { mprPlanes?: any[] }) | null;

  const help = useTestingHelpModal({
    introSessionKey: "dp.testing.measuring.intro.v1",
    getTitle: (mode) =>
      mode === "intro"
        ? "Ako pracovať s Measuring testom"
        : mode === "hint"
          ? `Hint — ${activeCase.title}`
          : `Result — ${activeCase.title}`,
    getSubtitle: (mode) => (mode === "intro" ? "Education → Testing → Measuring" : `${activeTask.title}`),
    renderBody: (mode) => {
      if (mode === "intro") {
        return (
          <>
            <div className={helpSection}>
              Táto stránka je test merania (Length / CobbAngle / ROI). Máš 3 kroky (Step 1–3) a každý krok má vlastný ZIP dataset.
            </div>
            <div className={helpSection + " grid gap-2"}>
              <div className="font-semibold text-zinc-100">Postup</div>
              <div>1) Vyber Step vľavo.</div>
              <div>2) Klikni „Načítať dataset (ZIP)“ (alebo re-load klikom na aktívny step).</div>
              <div>3) Klikni „Start task“ a urob meranie správnym toolom.</div>
              <div>4) Klikni „Submit“.</div>
            </div>
            <div className={helpSection + " grid gap-2"}>
              <div className="font-semibold text-zinc-100">Čo sa hodnotí</div>
              <div>- správna rovina / orientácia (ak je vyžadovaná)</div>
              <div>- hodnota merania vs referencia (tolerancia)</div>
              <div>- poloha merania (ak je zapnutá location tolerancia)</div>
            </div>
          </>
        );
      }

      if (mode === "hint") {
        return (
          <MeasuringHintPanel
            helpSectionClass={helpSection}
            activeTask={activeTask}
            refForActive={refForActive}
          />
        );
      }

      return (
        <MeasuringResultPanel
          helpSectionClass={helpSection}
          stepResult={stepResult}
          activeTask={activeTask}
          refForActive={refForActive}
          resultCandidate={resultCandidate}
          onExportPdf={exportResultsPdf}
        />
      );
    },
  });

  useEffect(() => {
    openResultRef.current = () => help.openHelp("result");
  }, [help]);

  const alertNode = uiError ? (
    <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{uiError}</div>
  ) : null;

  const caseItems = MEASURING_TEST_CONFIG.cases.map((c) => {
    const k = `${c.caseId}:${c.tasks[0].taskId}`;
    const r = results[k];
    const badge =
      r?.status === "submitted" ? (r.passed ? "OK" : "FAIL") : r?.status === "inProgress" ? "RUN" : "TODO";
    const badgeClassName =
      badge === "OK"
        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-100"
        : badge === "FAIL"
          ? "border-red-500/30 bg-red-500/10 text-red-100"
          : "border-white/10 bg-black/20 text-zinc-300";

    return {
      caseId: c.caseId,
      title: c.title,
      subtitle: c.tasks[0].title,
      badgeText: badge,
      badgeClassName,
    };
  });

  return (
    <>
      <TestingHelpModal
        open={help.open}
        title={help.title}
        subtitle={help.subtitle}
        body={help.body}
        onClose={help.closeHelp}
        closeLabel={help.closeLabel}
      />

      <div className={`${card} h-full min-h-0 overflow-hidden`} style={{ display: "grid", gridTemplateColumns: "380px 1fr" }}>
        <TestingLeftPanel
          headerTitle="Education = Measuring testing"
          headerSubtitle={`Režim: ${author ? "author" : "student"}.`}
          headerTag="MPR"
          alert={alertNode}
          cases={caseItems}
          activeCaseIndex={stepIndex}
          isLoading={isLoading}
          onSelectCase={(idx) => {
            if (isLoading) return;
            requestStep(idx);
          }}
          onReloadActiveCase={() => {
            if (isLoading) return;
            void loadCaseDataset();
          }}
          activeTaskTitle={`${activeCase.title}. ${activeTask.title}`}
          activeTaskHint={activeTask.hint}
          taskActionButton={
            <button
              className={testingBtnClassName}
              type="button"
              disabled={isLoading}
              onClick={() => help.openHelp(stepResult.status === "submitted" ? "result" : "hint")}
            >
              {stepResult.status === "submitted" ? "Result" : "Hint"}
            </button>
          }
          actions={
            <>
              <div className="grid grid-cols-2 gap-2">
                <button className={testingBtnClassName} onClick={goPrev} disabled={stepIndex === 0 || isLoading}>
                  Predošlé
                </button>
                <button
                  className={testingBtnClassName}
                  onClick={goNext}
                  disabled={stepIndex === MEASURING_TEST_CONFIG.cases.length - 1 || isLoading}
                >
                  Ďalšie
                </button>
              </div>

              <button className={testingBtnClassName} onClick={startTask} disabled={!imageIds.length || isLoading}>
                Start task
              </button>

              <button
                className={testingBtnClassName}
                onClick={submit}
                disabled={!taskStarted || isLoading || isSubmitting}
              >
                Submit
              </button>

              {author ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    className={testingBtnClassName}
                    onClick={() =>
                      saveRef({
                        acceptedTolerance,
                        acceptedLocationToleranceMm: activeTask.locationToleranceMm
                          ? acceptedLocationToleranceMm
                          : undefined,
                      })
                    }
                    disabled={!candidate || isLoading}
                  >
                    Uložiť referenciu
                  </button>
                  <button
                    className={testingBtnClassName}
                    onClick={() => downloadReferencesJson(MEASURING_TEST)}
                    disabled={isLoading}
                  >
                    Export JSON
                  </button>
                </div>
              ) : null}

              {author ? (
                <div className="grid grid-cols-2 gap-2">
                  <label className={testingBtnClassName + " cursor-pointer"}>
                    Import JSON
                    <input
                      type="file"
                      accept="application/json,.json"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        try {
                          await importReferencesJsonFile(MEASURING_TEST, f);
                          setRefs(loadReferences(MEASURING_TEST));
                          setError(null);
                        } catch (err: any) {
                          setError(err?.message ?? "Chyba pri importe JSON.");
                        }
                      }}
                    />
                  </label>
                  <button
                    className={testingBtnClassName}
                    onClick={() => {
                      clearReferences(MEASURING_TEST);
                      setRefs(loadReferences(MEASURING_TEST));
                    }}
                    disabled={isLoading}
                  >
                    Clear refs
                  </button>
                </div>
              ) : null}
            </>
          }
          extraSections={
            <>
              {author ? (
                <div className="mt-2 rounded-xl border border-white/10 bg-black/10 p-3">
                  <div className="text-xs font-semibold text-zinc-300">Akceptovaná odchýlka</div>
                  <div className="mt-2 grid gap-2">
                    <label className="grid gap-1 text-xs text-zinc-300">
                      Hodnota ({activeTask.unit})
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        className={field}
                        value={acceptedTolerance}
                        onChange={(e) => setAcceptedTolerance(Math.max(0, Number(e.target.value) || 0))}
                        disabled={isLoading}
                      />
                    </label>
                    {activeTask.locationToleranceMm ? (
                      <label className="grid gap-1 text-xs text-zinc-300">
                        Poloha (mm)
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          className={field}
                          value={acceptedLocationToleranceMm}
                          onChange={(e) => setAcceptedLocationToleranceMm(Math.max(0, Number(e.target.value) || 0))}
                          disabled={isLoading}
                        />
                      </label>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="mt-2 rounded-xl border border-white/10 bg-black/10 p-3">
                <div className="text-xs font-semibold text-zinc-300">Referencia</div>
                {refForActive ? (
                  <div className="mt-1 text-xs text-zinc-100">
                    {refForActive.value.toFixed(2)} {activeTask.unit}
                    <span className="ml-2 text-zinc-400">
                      ({refForActive.toolKey}
                      {refForActive.viewportOrientation && refForActive.viewportOrientation !== "UNKNOWN"
                        ? `, ${refForActive.viewportOrientation}`
                        : ""}
                      {refForActive.viewportId ? `, ${refForActive.viewportId}` : ""})
                    </span>
                    <div className="mt-1 text-[11px] text-zinc-400">
                      Tol: ±{effectiveTolerance} {activeTask.unit}
                      {effectiveLocationToleranceMm ? `, poloha ±${effectiveLocationToleranceMm} mm` : ""}
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-zinc-400">
                    Nie je uložená. {author ? "Sprav meranie a ulož." : "Popros autora o referenciu alebo import."}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-black/10 p-3">
                <div className="text-xs font-semibold text-zinc-300">Posledné meranie</div>
                {candidate ? (
                  <div className="mt-1 text-xs text-zinc-100">
                    {candidate.toolKey}. {candidate.value.toFixed(2)} {candidate.unit}
                    <div className="mt-1 text-[11px] text-zinc-400">
                      Viewport:{" "}
                      {candidate.viewportId ? candidate.viewportId : "—"}
                      {candidate.viewportOrientation && candidate.viewportOrientation !== "UNKNOWN"
                        ? ` (${candidate.viewportOrientation})`
                        : ""}
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-zinc-400">Zatiaľ nič.</div>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-black/10 p-3">
                <div className="text-xs font-semibold text-zinc-300">Výsledok</div>
                {stepResult.status === "submitted" ? (
                  <div className="mt-1 text-xs text-zinc-100">
                    <span className={stepResult.passed ? "text-emerald-200" : "text-red-200"}>
                      {stepResult.passed ? "OK" : "FAIL"}
                    </span>
                    <span className="ml-2 text-zinc-300">
                      {stepResult.measured?.toFixed(2)} {stepResult.unit}
                    </span>
                    <div className="mt-1 text-[11px] text-zinc-400">{stepResult.message}</div>
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-zinc-400">Zatiaľ neodovzdané.</div>
                )}
              </div>

              <div className="mt-3">
                <div className="text-xs font-semibold text-zinc-300">Upload (fallback)</div>
                <input
                  id="dicom-upload-measuring"
                  type="file"
                  multiple
                  accept=".dcm,.zip,application/dicom"
                  onChange={onPickFiles}
                  className="sr-only"
                  disabled={isLoading}
                />
                <label
                  htmlFor="dicom-upload-measuring"
                  className={testingBtnClassName + " mt-2 cursor-pointer select-none"}
                >
                  Nahrať vlastné DICOM
                </label>
                <div className="mt-2 text-xs text-zinc-400">
                  {pickedFilesCount ? `Vybraté súbory: ${pickedFilesCount}` : "Vyber .dcm alebo .zip."}
                </div>
              </div>

              {seriesList.length > 1 ? (
                <div className="mt-3">
                  <div className="text-xs font-semibold text-zinc-300">Series</div>
                  <select
                    className={field + " mt-2"}
                    value={selectedSeries?.seriesInstanceUid ?? ""}
                    onChange={(e) => onSelectSeries(e.target.value)}
                    disabled={isLoading}
                  >
                    {seriesList.map((s) => (
                      <option key={s.seriesInstanceUid} value={s.seriesInstanceUid}>
                        {(s.modality ?? "NA").toUpperCase()} | {s.instances.length} | {s.seriesKind}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </>
          }
        />

        <div className="h-full min-h-0" style={{ display: "grid", gridTemplateColumns: "56px 1fr" }}>
          <div className="border-r border-white/10 p-2">
            <TestingMeasuringToolbar
              toolGroupId={MEASURING_VOLUME_TOOLGROUP.toolGroupId}
              requiredToolKey={activeTask.toolKey}
              onResetAll={onResetAll}
              onUndoLast={onUndoLast}
              canUndo={hasAnnotations}
            />
          </div>

          <div className="h-full min-h-0">
            <TestingViewer
              imageIds={imageIds}
              activeToolset={toolset}
              resetSignal={viewerResetSignal}
              onViewportInfo={(info) => {
                if (info.renderingEngineId) setRenderingEngineId(info.renderingEngineId);
              }}
              onMeasurementChange={onMeasurementChange}
            />
          </div>
        </div>
      </div>
    </>
  );
}
