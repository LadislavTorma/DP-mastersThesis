import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getRenderingEngine } from "@cornerstonejs/core";
import * as csTools from "@cornerstonejs/tools";
import { jsPDF } from "jspdf";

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

import { MPR_TEST, MPR_TEST_CONFIG } from "./testing/mpr/mprConfig";
import { MEASURING_VOLUME_TOOLGROUP, useMeasuringToolset } from "./testing/measuring/MeasuringToolset";
import MprHintPanel from "./testing/mpr/MprHintPanel";
import MprResultPanel from "./testing/mpr/MprResultPanel";
import { applyMprPlanes, formatPoint, normalDiffDeg, originDiffMm, readMprPlanes } from "./testing/measuring/mpr";
import { useMprSession, type StepResult } from "./testing/mpr/useMprSession";
import { useAuth } from "../auth/AuthContext";
import { useAttemptReporter } from "./testing/useAttemptReporter";
import {
  clearMprReferences,
  downloadMprReferences,
  importMprReferencesFile,
  loadMprReferences,
  type MprReferenceEntry,
} from "./testing/mpr/mprStorage";

const card =
  "rounded-2xl border border-white/10 bg-white/[0.04] shadow-lg shadow-black/30";
const field =
  "w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-zinc-100 outline-none focus:ring-2 focus:ring-white/10";

function getInitialResults(): Record<string, StepResult> {
  const out: Record<string, StepResult> = {};
  for (const c of MPR_TEST_CONFIG.cases) {
    for (const t of c.tasks) {
      out[`${c.caseId}:${t.taskId}`] = { status: "todo", tries: 0 };
    }
  }
  return out;
}

export default function TestingMprPage() {
  const [stepIndex, setStepIndex] = useState<number>(0);
  const activeCase = MPR_TEST_CONFIG.cases[stepIndex];
  const activeTask = activeCase.tasks[0];

  const dataset = useDatasetLoader({
    caseAssetPath: activeCase.assetPath,
    caseIdForFilename: activeCase.caseId,
  });
  const toolset = useMeasuringToolset();

  const [refs, setRefs] = useState<Record<string, Record<string, MprReferenceEntry>>>({});
  const [results, setResults] = useState<Record<string, StepResult>>(getInitialResults());

  const [imageIds, setImageIds] = useState<string[]>([]);
  const [seriesList, setSeriesList] = useState<SeriesRecord[]>([]);
  const [selectedSeries, setSelectedSeries] = useState<SeriesRecord | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [acceptedMprOriginToleranceMm, setAcceptedMprOriginToleranceMm] = useState<number>(activeTask.mprOriginToleranceMm);
  const [acceptedMprNormalToleranceDeg, setAcceptedMprNormalToleranceDeg] = useState<number>(activeTask.mprNormalToleranceDeg);

  const [viewerResetSignal, setViewerResetSignal] = useState(0);
  const [taskStarted, setTaskStarted] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [renderingEngineId, setRenderingEngineId] = useState<string | undefined>(undefined);
  const [activeViewportId, setActiveViewportId] = useState<string | undefined>(undefined);
  const [resultScreenshots, setResultScreenshots] = useState<{
    yourSolutionUrl?: string;
    referenceSolutionUrl?: string;
  } | null>(null);

  const pendingAutoLoadStepRef = useRef<number | null>(null);
  const { role } = useAuth();
  const author = useMemo(() => role === "PROFESSOR", [role]);

  const isLoading = dataset.status === "loading";

  const stepKey = `${activeCase.caseId}:${activeTask.taskId}`;
  const stepResult = results[stepKey] ?? { status: "todo", tries: 0 };
  const refForActive = refs?.[activeCase.caseId]?.[activeTask.taskId];
  const effectiveMprOriginToleranceMm =
    typeof refForActive?.mprOriginToleranceMm === "number"
      ? refForActive.mprOriginToleranceMm
      : activeTask.mprOriginToleranceMm;
  const effectiveMprNormalToleranceDeg =
    typeof refForActive?.mprNormalToleranceDeg === "number"
      ? refForActive.mprNormalToleranceDeg
      : activeTask.mprNormalToleranceDeg;

  const openResultRef = useRef<() => void>(() => {});
  const getMprPlanes = useCallback(() => {
    return readMprPlanes(renderingEngineId, toolset.viewports as any);
  }, [renderingEngineId, toolset.viewports]);

  const drawSvgToCanvas = async (
    ctx: CanvasRenderingContext2D,
    svg: SVGSVGElement,
    width: number,
    height: number
  ) => {
    try {
      const clone = svg.cloneNode(true) as SVGSVGElement;
      clone.setAttribute("width", String(width));
      clone.setAttribute("height", String(height));
      if (!clone.getAttribute("viewBox")) {
        clone.setAttribute("viewBox", `0 0 ${width} ${height}`);
      }

      const data = new XMLSerializer().serializeToString(clone);
      const blob = new Blob([data], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);

      await new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => {
          ctx.drawImage(img, 0, 0, width, height);
          URL.revokeObjectURL(url);
          resolve();
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          resolve();
        };
        img.src = url;
      });
    } catch {
      // ignore
    }
  };

  const captureViewportCanvas = async (viewportId: string) => {
    try {
      const engine = getRenderingEngine(renderingEngineId ?? toolset.renderingEngineId);
      if (!engine) return null;
      const vp: any = engine.getViewport(viewportId);
      if (!vp) return null;
      const element: HTMLElement | null = vp?.element ?? null;
      const canvases = element ? Array.from(element.querySelectorAll("canvas")) : [];
      const baseCanvas: HTMLCanvasElement | null =
        canvases[0] ?? vp?.canvas ?? vp?.getCanvas?.() ?? null;
      if (!baseCanvas) return null;

      const canvas = document.createElement("canvas");
      canvas.width = baseCanvas.width;
      canvas.height = baseCanvas.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;

      if (canvases.length) {
        canvases.forEach((layer) => {
          try {
            if (layer.width === canvas.width && layer.height === canvas.height) {
              ctx.drawImage(layer, 0, 0);
            } else {
              ctx.drawImage(layer, 0, 0, canvas.width, canvas.height);
            }
          } catch {
            // ignore
          }
        });
      } else {
        ctx.drawImage(baseCanvas, 0, 0);
      }

      if (element) {
        const svgs = Array.from(element.querySelectorAll("svg")) as SVGSVGElement[];
        for (const svg of svgs) {
          // Overlay SVGs (crosshair lines) on top of canvas.
          // eslint-disable-next-line no-await-in-loop
          await drawSvgToCanvas(ctx, svg, canvas.width, canvas.height);
        }
      }

      return canvas;
    } catch {
      return null;
    }
  };

  const buildMprComposite = async () => {
    const ids = ["CT_AXIAL", "CT_SAGITTAL", "CT_CORONAL", "VOLUME_3D"];
    const shots: { id: string; canvas: HTMLCanvasElement | null }[] = [];
    for (const id of ids) {
      // eslint-disable-next-line no-await-in-loop
      const canvas = await captureViewportCanvas(id);
      shots.push({ id, canvas });
    }
    const first = shots.find((s) => s.canvas)?.canvas;
    if (!first) return null;

    const tileW = first.width;
    const tileH = first.height;
    const canvas = document.createElement("canvas");
    canvas.width = tileW * 2;
    canvas.height = tileH * 2;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    shots.forEach((s, idx) => {
      const x = (idx % 2) * tileW;
      const y = Math.floor(idx / 2) * tileH;
      if (s.canvas) {
        ctx.drawImage(s.canvas, x, y);
      } else {
        ctx.fillStyle = "#111";
        ctx.fillRect(x, y, tileW, tileH);
        ctx.fillStyle = "#bbb";
        ctx.font = "16px sans-serif";
        ctx.fillText(s.id, x + 12, y + 24);
      }
    });

    return {
      dataUrl: canvas.toDataURL("image/png"),
      width: canvas.width,
      height: canvas.height,
    };
  };

  const buildResultScreenshots = async () => {
    const your = await buildMprComposite();

    let reference: { dataUrl: string; width: number; height: number } | null = null;
    const currentPlanes = getMprPlanes();

    if (renderingEngineId && refForActive?.mprPlanes?.length) {
      const switched = applyMprPlanes(renderingEngineId, refForActive.mprPlanes as any);
      if (switched) {
        await new Promise<void>((resolve) => setTimeout(resolve, 120));
        reference = await buildMprComposite();

        if (currentPlanes?.length) {
          applyMprPlanes(renderingEngineId, currentPlanes as any);
          await new Promise<void>((resolve) => setTimeout(resolve, 80));
        }
      }
    }

    if (!your && !reference) return null;
    return {
      yourSolutionUrl: your?.dataUrl,
      referenceSolutionUrl: reference?.dataUrl,
    };
  };

  const exportResultsPdf = async () => {
    const ref = refForActive;
    const cand = submittedCandidate;
    if (!ref || !cand) return;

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
    doc.text("MPR Lines Test Result", left, y);
    y += 18;
    doc.setFontSize(10);

    line("Test", MPR_TEST.testId);
    line("Case", activeCase.caseId);
    line("Task", `${activeTask.taskId} - ${activeTask.title}`);
    line("Result", stepResult.passed ? "OK" : "FAIL");
    if (stepResult.message) line("Message", stepResult.message);
    line("Viewport", activeViewportId ?? "n/a");

    y += 6;
    const refMpr = ref.mprPlanes ?? [];
    const candMpr = cand.mprPlanes ?? [];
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

    const screenshots =
      resultScreenshots?.yourSolutionUrl || resultScreenshots?.referenceSolutionUrl
        ? resultScreenshots
        : await buildResultScreenshots();

    if (screenshots?.yourSolutionUrl || screenshots?.referenceSolutionUrl) {
      const pageWidth = doc.internal.pageSize.getWidth();
      const maxWidth = pageWidth - left * 2;
      const drawLabeledImage = async (title: string, dataUrl?: string) => {
        if (!dataUrl) return;
        const img = new Image();

        await new Promise<void>((resolve) => {
          img.onload = () => resolve();
          img.onerror = () => resolve();
          img.src = dataUrl;
        });

        if (!img.width || !img.height) return;

        const ratio = img.width / img.height || 1;
        const imgWidth = Math.min(maxWidth, img.width);
        const imgHeight = imgWidth / ratio;

        ensureSpace(imgHeight + 30);
        doc.setFontSize(11);
        doc.text(title, left, y);
        y += 8;
        doc.setDrawColor(90, 90, 90);
        doc.rect(left - 1, y - 1, imgWidth + 2, imgHeight + 2);
        doc.addImage(dataUrl, "PNG", left, y, imgWidth, imgHeight);
        y += imgHeight + 16;
      };

      await drawLabeledImage("Your solution", screenshots?.yourSolutionUrl);
      await drawLabeledImage("Reference solution", screenshots?.referenceSolutionUrl);

      ensureSpace(30);
      doc.setFontSize(10);
      doc.text("Legenda MPR liniek:", left, y);
      y += 12;
      doc.setFillColor(191, 33, 47);
      doc.rect(left, y - 8, 10, 10, "F");
      doc.text("Axial", left + 16, y);
      doc.setFillColor(0, 111, 60);
      doc.rect(left + 70, y - 8, 10, 10, "F");
      doc.text("Sagittal", left + 86, y);
      doc.setFillColor(38, 75, 150);
      doc.rect(left + 160, y - 8, 10, 10, "F");
      doc.text("Coronal", left + 176, y);

      doc.save(`mpr_${activeCase.caseId}_${activeTask.taskId}.pdf`);
      return;
    }

    doc.save(`mpr_${activeCase.caseId}_${activeTask.taskId}.pdf`);
  };

  const {
    candidate,
    submittedCandidate,
    saveRef,
    submit,
    setCandidate,
    setSubmittedCandidate,
  } = useMprSession({
    test: MPR_TEST,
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
    getActiveViewportId: () => activeViewportId,
  });

  const { isSubmitting, submitError } = useAttemptReporter({
    testId: MPR_TEST.testId,
    stepKey,
    activeCaseId: activeCase.caseId,
    activeTaskId: activeTask.taskId,
    stepResult,
    results,
  });

  const uiError = error ?? dataset.error ?? submitError ?? null;

  useEffect(() => {
    setRefs(loadMprReferences(MPR_TEST.testId));
  }, []);

  useEffect(() => {
    setAcceptedMprOriginToleranceMm(effectiveMprOriginToleranceMm);
    setAcceptedMprNormalToleranceDeg(effectiveMprNormalToleranceDeg);
  }, [effectiveMprNormalToleranceDeg, effectiveMprOriginToleranceMm, stepKey]);

  useEffect(() => {
    dataset.reset();
    setError(null);
    setImageIds([]);
    setSeriesList([]);
    setSelectedSeries(null);
    setTaskStarted(false);
    setResultScreenshots(null);
    setCandidate(null);
    setSubmittedCandidate(null);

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
  }, [dataset.imageIds]);

  const loadCaseDataset = async () => {
    setError(null);
    setViewerResetSignal((n) => n + 1);
    dataset.reset();
    await dataset.load();
  };

  const requestStep = (idx: number) => {
    if (idx < 0 || idx >= MPR_TEST_CONFIG.cases.length) return;
    setViewerResetSignal((n) => n + 1);
    dataset.reset();
    pendingAutoLoadStepRef.current = idx;
    setStepIndex(idx);
  };

  const onSelectSeries = (seriesInstanceUid: string) => {
    const s = seriesList.find((x) => x.seriesInstanceUid === seriesInstanceUid) ?? null;
    setSelectedSeries(s);

    if (s) setImageIds(sortSeriesImageIds(s));
    else setImageIds([]);

    setTaskStarted(false);
    setCandidate(null);
    setSubmittedCandidate(null);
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
      "Naozaj chces resetovat? Vymaze sa cele MPR nastavenie a stav ulohy."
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
  };

  const startTask = () => {
    setTaskStarted(true);
    setResultScreenshots(null);
    setCandidate(null);
    setError(null);
    setResults((prev) => ({
      ...prev,
      [stepKey]: { ...stepResult, status: "inProgress", message: undefined },
    }));
  };

  const helpSection = "rounded-xl border border-white/10 bg-black/20 p-3";

  const handleSubmit = async () => {
    submit();
    const screenshots = await buildResultScreenshots();
    setResultScreenshots(screenshots);
  };

  const help = useTestingHelpModal({
    introSessionKey: "dp.testing.mpr.intro.v1",
    getTitle: (mode) =>
      mode === "intro"
        ? "Ako pracovat s MPR lines testom"
        : mode === "hint"
          ? `Hint — ${activeCase.title}`
          : `Result — ${activeCase.title}`,
    getSubtitle: (mode) => (mode === "intro" ? "Education → Testing → MPR Lines" : `${activeTask.title}`),
    renderBody: (mode) => {
      if (mode === "intro") {
        return (
          <>
            <div className={helpSection}>
              Tato stranka je test nastavenia MPR lines. Mas 3 kroky (Step 1–3) a kazdy krok ma vlastny ZIP dataset.
            </div>
            <div className={helpSection + " grid gap-2"}>
              <div className="font-semibold text-zinc-100">Postup</div>
              <div>1) Vyber Step vlavo.</div>
              <div>2) Klikni "Start task" a nastav MPR lines.</div>
              <div>3) Klikni "Submit".</div>
            </div>
          </>
        );
      }

      if (mode === "hint") {
        return (
          <MprHintPanel
            helpSectionClass={helpSection}
            activeTask={activeTask}
            refForActive={refForActive}
          />
        );
      }

      return (
        <MprResultPanel
          helpSectionClass={helpSection}
          stepResult={stepResult}
          activeTask={activeTask}
          refForActive={refForActive}
          resultCandidate={submittedCandidate}
          activeViewportId={activeViewportId}
          resultScreenshots={resultScreenshots ?? undefined}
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

  const caseItems = MPR_TEST_CONFIG.cases.map((c) => {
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
          headerTitle="Education = MPR lines test"
          headerSubtitle={`Rezim: ${author ? "author" : "student"}.`}
          headerTag="MPR"
          inlineActiveDetails={detailsOpen}
          showStandaloneDetails={false}
          alert={alertNode}
          cases={caseItems}
          activeCaseIndex={stepIndex}
          isLoading={isLoading}
          onSelectCase={(idx) => {
            if (isLoading) return;
            setDetailsOpen(true);
            requestStep(idx);
          }}
          onReloadActiveCase={() => {
            if (isLoading) return;
            if (!detailsOpen) {
              setDetailsOpen(true);
              void loadCaseDataset();
              return;
            }
            void loadCaseDataset();
          }}
          activeTaskTitle={`${activeCase.title}. ${activeTask.title}`}
          activeTaskHint={activeTask.hint}
          taskActionButton={
            <button
              className={testingBtnClassName + " w-full justify-start"}
              type="button"
              disabled={isLoading}
              onClick={() => help.openHelp("hint")}
            >
              Assignment
            </button>
          }
          actions={
            <>
              <button className={testingBtnClassName} onClick={startTask} disabled={!imageIds.length || isLoading}>
                Start task
              </button>

              {author ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    className={testingBtnClassName}
                    onClick={() =>
                      saveRef({
                        mprOriginToleranceMm: acceptedMprOriginToleranceMm,
                        mprNormalToleranceDeg: acceptedMprNormalToleranceDeg,
                      })
                    }
                    disabled={isLoading}
                  >
                    Ulozit referenciu
                  </button>
                  <button
                    className={testingBtnClassName}
                    onClick={() => downloadMprReferences(MPR_TEST.testId)}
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
                          await importMprReferencesFile(MPR_TEST.testId, f);
                          setRefs(loadMprReferences(MPR_TEST.testId));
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
                      clearMprReferences(MPR_TEST.testId);
                      setRefs(loadMprReferences(MPR_TEST.testId));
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
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <label className="grid gap-1 text-xs text-zinc-300">
                      Origin (mm)
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        className={field}
                        value={acceptedMprOriginToleranceMm}
                        onChange={(e) => setAcceptedMprOriginToleranceMm(Math.max(0, Number(e.target.value) || 0))}
                        disabled={isLoading}
                      />
                    </label>
                    <label className="grid gap-1 text-xs text-zinc-300">
                      Normal (°)
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        className={field}
                        value={acceptedMprNormalToleranceDeg}
                        onChange={(e) => setAcceptedMprNormalToleranceDeg(Math.max(0, Number(e.target.value) || 0))}
                        disabled={isLoading}
                      />
                    </label>
                  </div>
                </div>
              ) : null}

              <div className="mt-2 rounded-xl border border-white/10 bg-black/10 p-3">
                <div className="text-xs font-semibold text-zinc-300">Referencia</div>
                {refForActive ? (
                  <div className="mt-1 text-xs text-zinc-100">
                    MPR planes: {refForActive.mprPlanes?.length ?? 0}
                    {refForActive.viewportId ? <span className="ml-2 text-zinc-400">({refForActive.viewportId})</span> : null}
                    <div className="mt-1 text-[11px] text-zinc-400">
                      Tol: origin ±{effectiveMprOriginToleranceMm} mm, normal ±{effectiveMprNormalToleranceDeg}°
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-zinc-400">
                    Nie je ulozena. {author ? "Nastav MPR a uloz." : "Popros autora o referenciu alebo import."}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-black/10 p-3">
                <div className="text-xs font-semibold text-zinc-300">Posledne nastavenie</div>
                {candidate ? (
                  <div className="mt-1 text-xs text-zinc-100">
                    MPR planes: {candidate.mprPlanes?.length ?? 0}
                    {candidate.viewportId ? <span className="ml-2 text-zinc-400">({candidate.viewportId})</span> : null}
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-zinc-400">Zatial nic.</div>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-black/10 p-3">
                <div className="text-xs font-semibold text-zinc-300">Vysledok</div>
                {stepResult.status === "submitted" ? (
                  <div className="mt-1 text-xs text-zinc-100">
                    <span className={stepResult.passed ? "text-emerald-200" : "text-red-200"}>
                      {stepResult.passed ? "OK" : "FAIL"}
                    </span>
                    {stepResult.message ? <div className="mt-1 text-[11px] text-zinc-400">{stepResult.message}</div> : null}
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-zinc-400">Zatial neodovzdane.</div>
                )}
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
          footerActions={
            <button
              className={testingBtnClassName}
              onClick={() => {
                void handleSubmit();
              }}
              disabled={!taskStarted || isLoading || isSubmitting}
            >
              Submit
            </button>
          }
        />

        <div className="h-full min-h-0" style={{ display: "grid", gridTemplateColumns: "56px 1fr" }}>
          <div className="border-r border-white/10 p-2">
            <TestingMeasuringToolbar
              toolGroupId={MEASURING_VOLUME_TOOLGROUP.toolGroupId}
              requiredToolKey=""
              onResetAll={onResetAll}
              onUndoLast={() => {}}
              canUndo={false}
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
              onViewportActivated={(viewportId?: string) => {
                setActiveViewportId(viewportId);
              }}
            />
          </div>
        </div>
      </div>
    </>
  );
}
