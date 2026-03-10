import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as csCore from "@cornerstonejs/core";
import { getRenderingEngine } from "@cornerstonejs/core";
import { jsPDF } from "jspdf";
import * as csTools from "@cornerstonejs/tools";

import { handleFileUpload } from "../viewer/DCMloader/loadFromFileUtils";
import { activateTool } from "../viewer/DCMviewer/ToolService";
import {
  buildSeriesIndex,
  pickDefaultSeries,
  sortSeriesImageIds,
  type SeriesRecord,
} from "../viewer/study/studyManager";

import TestingHelpModal from "./TestingHelpModal";
import TestingSegmentationToolbar from "./TestingSegmentationToolbar";

import TestingLeftPanel, {
  testingBtnClassName,
} from "./testing/core/TestingLeftPanel";
import TestingViewer from "./testing/core/TestingViewer";
import { useDatasetLoader } from "./testing/core/useDatasetLoader";
import { useTestingHelpModal } from "./testing/core/useTestingHelpModal";

import {
  SEGMENTATION_TEST,
  SEGMENTATION_TEST_CONFIG,
} from "./testing/segmentation/segmentationConfig";
import {
  SEGMENTATION_VOLUME_TOOLGROUP,
  useSegmentationToolset,
  SEGMENTATION_VOLUME_ID,
} from "./testing/segmentation/SegmentationToolset";
import SegmentationHintPanel from "./testing/segmentation/SegmentationHintPanel";
import SegmentationResultPanel from "./testing/segmentation/SegmentationResultPanel";
import {
  useSegmentationSession,
  type StepResult,
} from "./testing/segmentation/useSegmentationSession";
import { useAuth } from "../auth/AuthContext";
import { useAttemptReporter } from "./testing/useAttemptReporter";
import {
  clearSegmentationReferences,
  downloadSegmentationReferences,
  importSegmentationReferencesFile,
  loadSegmentationReferences,
  type SegmentationReferenceEntry,
} from "./testing/segmentation/segmentationStorage";
import {
  clearSegmentationData,
  computeSegmentationStats,
} from "./testing/segmentation/segmentationUtils";

const card =
  "rounded-2xl border border-white/10 bg-white/[0.04] shadow-lg shadow-black/30";
const field =
  "w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-zinc-100 outline-none focus:ring-2 focus:ring-white/10";

function getInitialResults(): Record<string, StepResult> {
  const out: Record<string, StepResult> = {};
  for (const c of SEGMENTATION_TEST_CONFIG.cases) {
    for (const t of c.tasks) {
      out[`${c.caseId}:${t.taskId}`] = { status: "todo", tries: 0 };
    }
  }
  return out;
}

export default function TestingSegmentationPage() {
  const [stepIndex, setStepIndex] = useState<number>(0);
  const activeCase = SEGMENTATION_TEST_CONFIG.cases[stepIndex];
  const activeTask = activeCase.tasks[0];

  const dataset = useDatasetLoader({
    caseAssetPath: activeCase.assetPath,
    caseIdForFilename: activeCase.caseId,
  });
  const toolset = useSegmentationToolset();

  const [refs, setRefs] = useState<
    Record<string, Record<string, SegmentationReferenceEntry>>
  >({});
  const [results, setResults] = useState<Record<string, StepResult>>(
    getInitialResults()
  );

  const [imageIds, setImageIds] = useState<string[]>([]);
  const [seriesList, setSeriesList] = useState<SeriesRecord[]>([]);
  const [selectedSeries, setSelectedSeries] = useState<SeriesRecord | null>(
    null
  );

  const [pickedFilesCount, setPickedFilesCount] = useState<number>(0);
  const [isPickingFiles, setIsPickingFiles] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acceptedVolumeTolerancePct, setAcceptedVolumeTolerancePct] = useState<number>(activeTask.volumeTolerancePct);
  const [acceptedCentroidToleranceMm, setAcceptedCentroidToleranceMm] = useState<number>(activeTask.centroidToleranceMm);

  const [viewerResetSignal, setViewerResetSignal] = useState(0);

  const [taskStarted, setTaskStarted] = useState(false);
  const [renderingEngineId, setRenderingEngineId] = useState<
    string | undefined
  >(undefined);

  const pendingAutoLoadStepRef = useRef<number | null>(null);
  const { role } = useAuth();
  const author = useMemo(() => role === "PROFESSOR", [role]);

  const isLoading = dataset.status === "loading" || isPickingFiles;

  const stepKey = `${activeCase.caseId}:${activeTask.taskId}`;
  const stepResult = results[stepKey] ?? { status: "todo", tries: 0 };
  const refForActive = refs?.[activeCase.caseId]?.[activeTask.taskId];
  const effectiveVolumeTolerancePct =
    typeof refForActive?.acceptedVolumeTolerancePct === "number"
      ? refForActive.acceptedVolumeTolerancePct
      : activeTask.volumeTolerancePct;
  const effectiveCentroidToleranceMm =
    typeof refForActive?.acceptedCentroidToleranceMm === "number"
      ? refForActive.acceptedCentroidToleranceMm
      : activeTask.centroidToleranceMm;

  const openResultRef = useRef<() => void>(() => {});

  const derivedLabelmapVolumeRef = useRef<any>(null);
  const activeSegmentationIdRef = useRef<string | null>(null);

  const viewportIds = useMemo(
    () => toolset.viewports.map((vp: any) => vp.id),
    [toolset.viewports]
  );

  const getSegmentationStats = useCallback(() => {
    let segId = activeSegmentationIdRef.current;

    if (!segId) {
      try {
        const primaryVpId = viewportIds[0];
        const activeSeg = primaryVpId
          ? (csTools as any)?.segmentation?.activeSegmentation?.getActiveSegmentation?.(
              primaryVpId
            )
          : null;
        segId = activeSeg?.segmentationId ?? null;
      } catch {
        // ignore
      }
    }

    if (segId) {
      try {
        const seg = (csTools as any)?.segmentation?.state?.getSegmentation?.(segId);
        const labelmapData = seg?.representationData?.Labelmap;
        const volumeId = labelmapData?.volumeId;
        let volume = volumeId ? (csCore as any)?.cache?.getVolume?.(volumeId) : null;

        if (!volume && Array.isArray(labelmapData?.imageIds) && labelmapData.imageIds.length > 0) {
          const firstImageId = labelmapData.imageIds[0];
          volume = (csCore as any)?.cache?.getVolumeContainingImageId?.(firstImageId) ?? null;
        }

        const statsFromCache = volume ? computeSegmentationStats(volume) : null;
        if (statsFromCache) return statsFromCache;
      } catch {
        // ignore
      }
    }

    return computeSegmentationStats(derivedLabelmapVolumeRef.current);
  }, [viewportIds]);

  const captureViewportScreenshot = () => {
    try {
      const engine = getRenderingEngine(
        renderingEngineId ?? toolset.renderingEngineId
      );
      if (!engine) return null;
      const viewportId = (toolset.viewports as any[])[0]?.id;
      if (!viewportId) return null;
      const vp: any = engine.getViewport(viewportId);
      const baseCanvas: HTMLCanvasElement | null =
        vp?.canvas ??
        vp?.getCanvas?.() ??
        vp?.element?.querySelector?.("canvas") ??
        null;
      if (!baseCanvas) return null;

      const canvas = document.createElement("canvas");
      canvas.width = baseCanvas.width;
      canvas.height = baseCanvas.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(baseCanvas, 0, 0);
      return canvas.toDataURL("image/png");
    } catch {
      return null;
    }
  };

  const exportResultsPdf = () => {
    const ref = refForActive;
    const cand = submittedCandidate;
    if (!ref || !cand) return;

    const diffPct =
      ref.voxelCount > 0
        ? (Math.abs(ref.voxelCount - cand.voxelCount) / ref.voxelCount) * 100
        : null;
    const centroidDiff =
      ref.centroidMm && cand.centroidMm
        ? Math.sqrt(
            Math.pow(ref.centroidMm[0] - cand.centroidMm[0], 2) +
              Math.pow(ref.centroidMm[1] - cand.centroidMm[1], 2) +
              Math.pow(ref.centroidMm[2] - cand.centroidMm[2], 2)
          )
        : null;

    const volumeOk =
      diffPct !== null ? diffPct <= activeTask.volumeTolerancePct : null;
    const centroidOk =
      centroidDiff !== null
        ? centroidDiff <= activeTask.centroidToleranceMm
        : null;

    const screenshot = captureViewportScreenshot();

    const doc = new jsPDF({ unit: "pt", format: "a4" });
    let y = 48;
    const left = 40;
    const pageHeight = doc.internal.pageSize.getHeight();

    const setColor = (rgb: [number, number, number]) =>
      doc.setTextColor(rgb[0], rgb[1], rgb[2]);
    const resetColor = () => doc.setTextColor(20, 20, 20);
    const ensureSpace = (needed: number) => {
      if (y + needed <= pageHeight - 48) return;
      doc.addPage();
      y = 48;
    };
    const sectionTitle = (label: string) => {
      ensureSpace(22);
      doc.setFontSize(12);
      resetColor();
      doc.text(label, left, y);
      y += 14;
      doc.setFontSize(10);
    };
    const line = (
      label: string,
      value: string,
      color?: [number, number, number]
    ) => {
      ensureSpace(14);
      resetColor();
      doc.text(`${label}:`, left, y);
      if (color) setColor(color);
      doc.text(value, left + 90, y);
      resetColor();
      y += 12;
    };

    doc.setFontSize(16);
    doc.text("Segmentation Test Result", left, y);
    y += 18;

    doc.setFontSize(10);
    line("Test", SEGMENTATION_TEST.testId);
    line("Case", activeCase.caseId);
    line("Task", `${activeTask.taskId} - ${activeTask.title}`);
    line(
      "Result",
      stepResult.passed ? "OK" : "FAIL",
      stepResult.passed ? [16, 185, 129] : [239, 68, 68]
    );
    if (stepResult.message) line("Message", stepResult.message);

    y += 8;
    sectionTitle("Objem");
    line("Voxely", `${cand.voxelCount}`, [16, 185, 129]);
    line("Referencia", `${ref.voxelCount}`, [245, 158, 11]);
    line(
      "Rozdiel",
      diffPct !== null
        ? `${diffPct.toFixed(1)}% (tol ${activeTask.volumeTolerancePct}%)`
        : "n/a",
      volumeOk === null ? undefined : volumeOk ? [16, 185, 129] : [239, 68, 68]
    );

    y += 6;
    sectionTitle("Centroid");
    line(
      "Segmentacia",
      cand.centroidMm ? cand.centroidMm.map((v) => v.toFixed(1)).join(", ") : "n/a",
      [16, 185, 129]
    );
    line(
      "Referencia",
      ref.centroidMm ? ref.centroidMm.map((v) => v.toFixed(1)).join(", ") : "n/a",
      [245, 158, 11]
    );
    line(
      "Diff",
      centroidDiff !== null
        ? `${centroidDiff.toFixed(1)} mm (tol ${activeTask.centroidToleranceMm} mm)`
        : "n/a",
      centroidOk === null ? undefined : centroidOk ? [16, 185, 129] : [239, 68, 68]
    );

    if (screenshot) {
      const pageWidth = doc.internal.pageSize.getWidth();
      const maxWidth = pageWidth - left * 2;
      const img = new Image();

      img.onload = () => {
        const ratio = img.width / img.height || 1;
        const imgWidth = Math.min(maxWidth, img.width);
        const imgHeight = imgWidth / ratio;
        ensureSpace(imgHeight + 10);
        doc.addImage(screenshot, "PNG", left, y, imgWidth, imgHeight);
        doc.save(`segmentation_${activeCase.caseId}_${activeTask.taskId}.pdf`);
      };

      img.onerror = () => {
        doc.save(`segmentation_${activeCase.caseId}_${activeTask.taskId}.pdf`);
      };

      img.src = screenshot;
    } else {
      doc.save(`segmentation_${activeCase.caseId}_${activeTask.taskId}.pdf`);
    }
  };

  const {
    candidate,
    submittedCandidate,
    saveRef,
    submit,
    setCandidate,
    setSubmittedCandidate,
  } = useSegmentationSession({
    test: SEGMENTATION_TEST,
    activeCaseId: activeCase.caseId,
    activeTaskId: activeTask.taskId,
    activeTask,
    author,
    stepKey,
    setResults,
    setRefs,
    onError: setError,
    onOpenResult: () => openResultRef.current(),
    getSegmentationStats,
  });

  const { isSubmitting, submitError } = useAttemptReporter({
    testId: SEGMENTATION_TEST.testId,
    stepKey,
    activeCaseId: activeCase.caseId,
    activeTaskId: activeTask.taskId,
    stepResult,
    results,
  });

  const uiError = error ?? dataset.error ?? submitError ?? null;

  useEffect(() => {
    const E = (csTools as any)?.Enums?.Events;
    const target = (csCore as any)?.eventTarget;
    if (!target?.addEventListener) return;

    const ev1 =
      E?.SEGMENTATION_DATA_MODIFIED ??
      E?.SEGMENTATION_MODIFIED ??
      "CORNERSTONE_TOOLS_SEGMENTATION_DATA_MODIFIED";

    const ev2 = E?.SEGMENTATION_MODIFIED ?? "CORNERSTONE_TOOLS_SEGMENTATION_MODIFIED";

    const handler = (evt: any) => {
      const segIdFromEvent = evt?.detail?.segmentationId;
      if (!activeSegmentationIdRef.current && segIdFromEvent) {
        activeSegmentationIdRef.current = segIdFromEvent;
      }

      const activeSegId = activeSegmentationIdRef.current;
      if (activeSegId && segIdFromEvent && segIdFromEvent !== activeSegId) return;

      const stats = getSegmentationStats();
      if (!stats || !stats.voxelCount || stats.voxelCount <= 0) {
        setCandidate(null);
        return;
      }

      setCandidate(stats);
      setError(null);
    };

    target.addEventListener(ev1, handler);
    target.addEventListener(ev2, handler);

    return () => {
      target.removeEventListener(ev1, handler);
      target.removeEventListener(ev2, handler);
    };
  }, [getSegmentationStats, setCandidate, setError]);

  useEffect(() => {
    setRefs(loadSegmentationReferences(SEGMENTATION_TEST.testId));
  }, []);

  useEffect(() => {
    setAcceptedVolumeTolerancePct(effectiveVolumeTolerancePct);
    setAcceptedCentroidToleranceMm(effectiveCentroidToleranceMm);
  }, [effectiveCentroidToleranceMm, effectiveVolumeTolerancePct, stepKey]);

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

    if (pendingAutoLoadStepRef.current === stepIndex) {
      pendingAutoLoadStepRef.current = null;
      void dataset.load();
    }
  }, [dataset.load, dataset.reset, stepIndex, setCandidate, setSubmittedCandidate]);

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
  }, [dataset.imageIds, setCandidate, setSubmittedCandidate]);

  const loadCaseDataset = async () => {
    setError(null);
    setViewerResetSignal((n) => n + 1);
    dataset.reset();
    await dataset.load();
  };

  const requestStep = (idx: number) => {
    if (idx < 0 || idx >= SEGMENTATION_TEST_CONFIG.cases.length) return;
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
      setError(e?.message ?? "Chyba pri nahrati suborov.");
    } finally {
      setIsPickingFiles(false);
    }
  };

  const onSelectSeries = (seriesInstanceUid: string) => {
    const s =
      seriesList.find((x) => x.seriesInstanceUid === seriesInstanceUid) ?? null;
    setSelectedSeries(s);

    if (s) setImageIds(sortSeriesImageIds(s));
    else setImageIds([]);

    setCandidate(null);
    setTaskStarted(false);
    setSubmittedCandidate(null);
  };

  const clearSegmentation = useCallback(() => {
    clearSegmentationData(derivedLabelmapVolumeRef.current);
    try {
      const re = (csCore as any).getRenderingEngine?.(
        renderingEngineId ?? toolset.renderingEngineId
      );
      if (re?.renderViewports) re.renderViewports(viewportIds);
    } catch {
      // ignore
    }
  }, [renderingEngineId, toolset.renderingEngineId, viewportIds]);

  useEffect(() => {
    if (!imageIds.length) return;

    let cancelled = false;

    const sanitize = (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, "_");
    const nextSegmentationId = sanitize(
      `seg_${activeCase.caseId}_${selectedSeries?.seriesInstanceUid ?? "series"}`
    );

    const LABELMAP =
      (csTools as any)?.Enums?.SegmentationRepresentations?.Labelmap;

    const cleanupPrev = () => {
      const prevId = activeSegmentationIdRef.current;
      if (!prevId || prevId === nextSegmentationId) return;

      for (const vpId of viewportIds) {
        try {
          (csTools as any)?.segmentation?.removeLabelmapRepresentation?.(
            vpId,
            prevId,
            true
          );
        } catch {
          // ignore
        }
      }

      try {
        (csTools as any)?.segmentation?.removeSegmentation?.(prevId);
      } catch {
        // ignore
      }

      activeSegmentationIdRef.current = null;
      derivedLabelmapVolumeRef.current = null;
    };

    const init = async () => {
      cleanupPrev();
      if (cancelled) return;

      setError(null);

      // Dolezite. Odstran base volume z cache, aby sa nerecykloval stary dataset.
      try {
        (csCore as any)?.cache?.removeVolumeLoadObject?.(SEGMENTATION_VOLUME_ID);
      } catch {
        // ignore
      }

      // Base volume
      try {
        const baseVolume = await (csCore as any).volumeLoader.createAndCacheVolume(
          SEGMENTATION_VOLUME_ID,
          { imageIds }
        );
        await baseVolume.load();
      } catch (e: any) {
        if (!cancelled) {
          setError(e?.message ?? "Chyba pri createAndCacheVolume pre segmentation.");
        }
        return;
      }

      if (cancelled) return;

      // Derived labelmap volume
      try {
        const derived = await (csCore as any).volumeLoader.createAndCacheDerivedLabelmapVolume(
          SEGMENTATION_VOLUME_ID,
          { volumeId: nextSegmentationId }
        );
        derivedLabelmapVolumeRef.current = derived;
        if (derived?.load) await derived.load();
      } catch (e: any) {
        if (!cancelled) {
          setError(
            e?.message ?? "Chyba pri createAndCacheDerivedLabelmapVolume."
          );
        }
        return;
      }

      if (cancelled) return;

      // Segmentation state
      const existing = (csTools as any)?.segmentation?.state?.getSegmentation?.(
        nextSegmentationId
      );

      if (!existing) {
        try {
          (csTools as any)?.segmentation?.addSegmentations?.(
            [
              {
                segmentationId: nextSegmentationId,
                representation: {
                  type: LABELMAP,
                  data: { volumeId: nextSegmentationId },
                },
              },
            ],
            true
          );
        } catch (e: any) {
          if (!cancelled) {
            setError(e?.message ?? "Chyba pri addSegmentations.");
          }
          return;
        }
      }

      // Wait for viewports, then attach representation
      for (let attempt = 0; attempt < 20; attempt += 1) {
        if (cancelled) return;

        const renderingEngine = (csCore as any).getRenderingEngine?.(
          renderingEngineId ?? toolset.renderingEngineId
        );

        const allReady =
          !!renderingEngine && viewportIds.every((vpId) => !!renderingEngine.getViewport(vpId));

        if (!allReady) {
          await new Promise((r) => setTimeout(r, 100));
          continue;
        }

        for (const vpId of viewportIds) {
          try {
            // remove stale reps if present
            try {
              (csTools as any)?.segmentation?.removeLabelmapRepresentation?.(
                vpId,
                nextSegmentationId,
                true
              );
            } catch {}

            await (csTools as any)?.segmentation?.addLabelmapRepresentationToViewport?.(
              vpId,
              [{ segmentationId: nextSegmentationId, type: LABELMAP }]
            );

            (csTools as any)?.segmentation?.activeSegmentation?.setActiveSegmentation?.(
              vpId,
              nextSegmentationId
            );
          } catch (e: any) {
            if (!cancelled) {
              setError(
                e?.message ?? "Chyba pri addLabelmapRepresentationToViewport."
              );
            }
            return;
          }
        }

        try {
          (csTools as any)?.segmentation?.segmentIndex?.setActiveSegmentIndex?.(
            nextSegmentationId,
            1
          );
        } catch {
          // ignore
        }

        activeSegmentationIdRef.current = nextSegmentationId;

        clearSegmentation();

        try {
          const re2 = (csCore as any).getRenderingEngine?.(
            renderingEngineId ?? toolset.renderingEngineId
          );
          re2?.renderViewports?.(viewportIds);
        } catch {
          // ignore
        }

        return;
      }

      if (!cancelled) {
        setError("Viewporty nie su ready. Segmentacia sa neinitla.");
      }
    };

    void init();

    return () => {
      cancelled = true;
    };
  }, [
    activeCase.caseId,
    clearSegmentation,
    imageIds,
    renderingEngineId,
    selectedSeries?.seriesInstanceUid,
    toolset.renderingEngineId,
    viewportIds,
  ]);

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
      "Naozaj chces resetovat? Vymaze sa segmentacia a stav ulohy."
    );
    if (!ok) return;

    clearSegmentation();
    setViewerResetSignal((n) => n + 1);
    help.closeHelp();
    resetCurrentTaskState();
  };

  const onUndoLast = () => {
    clearSegmentation();
    setCandidate(null);
    setSubmittedCandidate(null);
    setError(null);
  };

  const startTask = () => {
    setTaskStarted(true);
    setCandidate(null);
    setError(null);
    activateTool(SEGMENTATION_VOLUME_TOOLGROUP.toolGroupId, activeTask.requiredToolKey);
    setResults((prev) => ({
      ...prev,
      [stepKey]: { ...stepResult, status: "inProgress", message: undefined },
    }));
  };

  const helpSection = "rounded-xl border border-white/10 bg-black/20 p-3";

  const help = useTestingHelpModal({
    introSessionKey: "dp.testing.segmentation.intro.v1",
    getTitle: (mode) =>
      mode === "intro"
        ? "Ako pracovat so Segmentation testom"
        : mode === "hint"
        ? `Hint. ${activeCase.title}`
        : `Result. ${activeCase.title}`,
    getSubtitle: (mode) =>
      mode === "intro" ? "Education → Testing → Segmentation" : `${activeTask.title}`,
    renderBody: (mode) => {
      if (mode === "intro") {
        return (
          <>
            <div className={helpSection}>
              Tato stranka testuje segmentaciu v DICOMoch. Mas 3 kroky (Step 1–3) a kazdy krok ma vlastny ZIP dataset.
            </div>
            <div className={helpSection + " grid gap-2"}>
              <div className="font-semibold text-zinc-100">Postup</div>
              <div>1) Vyber Step vlavo.</div>
              <div>2) Klikni "Start task" a sprav segmentaciu.</div>
              <div>3) Klikni "Submit".</div>
            </div>
          </>
        );
      }

      if (mode === "hint") {
        return (
          <SegmentationHintPanel
            helpSectionClass={helpSection}
            activeTask={activeTask}
            refForActive={refForActive}
          />
        );
      }

      return (
        <SegmentationResultPanel
          helpSectionClass={helpSection}
          stepResult={stepResult}
          activeTask={activeTask}
          refForActive={refForActive}
          resultCandidate={submittedCandidate}
          onExportPdf={exportResultsPdf}
        />
      );
    },
  });

  useEffect(() => {
    openResultRef.current = () => help.openHelp("result");
  }, [help]);

  const alertNode = uiError ? (
    <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
      {uiError}
    </div>
  ) : null;

  const caseItems = SEGMENTATION_TEST_CONFIG.cases.map((c) => {
    const k = `${c.caseId}:${c.tasks[0].taskId}`;
    const r = results[k];
    const badge =
      r?.status === "submitted"
        ? r.passed
          ? "OK"
          : "FAIL"
        : r?.status === "inProgress"
        ? "RUN"
        : "TODO";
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

      <div
        className={`${card} h-full min-h-0 overflow-hidden`}
        style={{ display: "grid", gridTemplateColumns: "380px 1fr" }}
      >
        <TestingLeftPanel
          headerTitle="Education = Segmentation test"
          headerSubtitle={`Rezim: ${author ? "author" : "student"}.`}
          headerTag="SEG"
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
              onClick={() =>
                help.openHelp(stepResult.status === "submitted" ? "result" : "hint")
              }
            >
              {stepResult.status === "submitted" ? "Result" : "Hint"}
            </button>
          }
          actions={
            <>
              <div className="grid grid-cols-2 gap-2">
                <button
                  className={testingBtnClassName}
                  onClick={goPrev}
                  disabled={stepIndex === 0 || isLoading}
                >
                  Predosle
                </button>
                <button
                  className={testingBtnClassName}
                  onClick={goNext}
                  disabled={
                    stepIndex === SEGMENTATION_TEST_CONFIG.cases.length - 1 ||
                    isLoading
                  }
                >
                  Dalsie
                </button>
              </div>

              <button
                className={testingBtnClassName}
                onClick={startTask}
                disabled={!imageIds.length || isLoading}
              >
                Start task
              </button>

              <button
                className={testingBtnClassName}
                onClick={submit}
                disabled={!taskStarted || stepResult.status === "submitted" || isLoading || isSubmitting}
              >
                Submit
              </button>

              {author ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    className={testingBtnClassName}
                    onClick={() =>
                      saveRef({
                        acceptedVolumeTolerancePct,
                        acceptedCentroidToleranceMm,
                      })
                    }
                    disabled={isLoading}
                  >
                    Ulozit referenciu
                  </button>
                  <button
                    className={testingBtnClassName}
                    onClick={() =>
                      downloadSegmentationReferences(SEGMENTATION_TEST.testId)
                    }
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
                          await importSegmentationReferencesFile(
                            SEGMENTATION_TEST.testId,
                            f
                          );
                          setRefs(loadSegmentationReferences(SEGMENTATION_TEST.testId));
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
                      clearSegmentationReferences(SEGMENTATION_TEST.testId);
                      setRefs(loadSegmentationReferences(SEGMENTATION_TEST.testId));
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
                      Objem (%)
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        className={field}
                        value={acceptedVolumeTolerancePct}
                        onChange={(e) => setAcceptedVolumeTolerancePct(Math.max(0, Number(e.target.value) || 0))}
                        disabled={isLoading}
                      />
                    </label>
                    <label className="grid gap-1 text-xs text-zinc-300">
                      Centroid (mm)
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        className={field}
                        value={acceptedCentroidToleranceMm}
                        onChange={(e) => setAcceptedCentroidToleranceMm(Math.max(0, Number(e.target.value) || 0))}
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
                    Voxely: {refForActive.voxelCount}
                    {refForActive.centroidMm ? (
                      <span className="ml-2 text-zinc-400">Centroid OK</span>
                    ) : null}
                    <div className="mt-1 text-[11px] text-zinc-400">
                      Tol: objem ±{effectiveVolumeTolerancePct}%, centroid ±{effectiveCentroidToleranceMm} mm
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-zinc-400">
                    Nie je ulozena.{" "}
                    {author ? "Segmentuj a uloz." : "Popros autora o referenciu alebo import."}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-black/10 p-3">
                <div className="text-xs font-semibold text-zinc-300">Posledna segmentacia</div>
                {candidate ? (
                  <div className="mt-1 text-xs text-zinc-100">Voxely: {candidate.voxelCount}</div>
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
                    {stepResult.message ? (
                      <div className="mt-1 text-[11px] text-zinc-400">{stepResult.message}</div>
                    ) : null}
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-zinc-400">Zatial neodovzdane.</div>
                )}
              </div>

              <div className="mt-3">
                <div className="text-xs font-semibold text-zinc-300">Upload (fallback)</div>
                <input
                  id="dicom-upload-seg"
                  type="file"
                  multiple
                  accept=".dcm,.zip,application/dicom"
                  onChange={onPickFiles}
                  className="sr-only"
                  disabled={isLoading}
                />
                <label
                  htmlFor="dicom-upload-seg"
                  className={testingBtnClassName + " mt-2 cursor-pointer select-none"}
                >
                  Nahrat vlastne DICOM
                </label>
                <div className="mt-2 text-xs text-zinc-400">
                  {pickedFilesCount ? `Vybrate subory: ${pickedFilesCount}` : "Vyber .dcm alebo .zip."}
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
            <TestingSegmentationToolbar
              toolGroupId={SEGMENTATION_VOLUME_TOOLGROUP.toolGroupId}
              requiredToolKey={activeTask.requiredToolKey}
              onResetAll={onResetAll}
              onUndoLast={onUndoLast}
              canUndo={taskStarted}
              disabled={!taskStarted}
            />
          </div>

          <div className="h-full min-h-0">
            <TestingViewer
              imageIds={imageIds}
              activeToolset={toolset}
              interactionLocked={!taskStarted}
              lockMessage="Start the task to enable viewer interaction."
              resetSignal={viewerResetSignal}
              onViewportInfo={(info) => {
                if (info.renderingEngineId) setRenderingEngineId(info.renderingEngineId);
              }}
            />
          </div>
        </div>
      </div>
    </>
  );
}