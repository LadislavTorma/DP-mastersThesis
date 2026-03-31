import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as csCore from "@cornerstonejs/core";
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
  buildInitialResults,
  useTestingTaskFlow,
} from "./testing/core/useTestingTaskFlow";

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
import { captureViewportPngDataUrl } from "./testing/core/viewportCapture";
import { cardClass, fieldClass } from "../styles/commonClasses";
import { jsPDF } from "jspdf";
import { renderMprPdfReport } from "./testing/mpr/mprPdfReport";

const card = cardClass;
const field = "w-full " + fieldClass;

const initialResults = buildInitialResults(
  SEGMENTATION_TEST_CONFIG.cases,
  () => ({ status: "todo", tries: 0 } as StepResult)
);

export default function TestingSegmentationPage() {
  const [viewerResetSignal, setViewerResetSignal] = useState(0);
  const { activeCase, activeTask, pendingAutoLoadStepRef, requestStep, stepIndex, stepKey } =
    useTestingTaskFlow(SEGMENTATION_TEST_CONFIG.cases, () => {
      setViewerResetSignal((n) => n + 1);
    });

  const dataset = useDatasetLoader({
    caseAssetPath: activeCase.assetPath,
    caseIdForFilename: activeCase.caseId,
  });
  const toolset = useSegmentationToolset();

  const [refs, setRefs] = useState<
    Record<string, Record<string, SegmentationReferenceEntry>>
  >({});
  const [results, setResults] = useState<Record<string, StepResult>>(initialResults);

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

  const [taskStarted, setTaskStarted] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [renderingEngineId, setRenderingEngineId] = useState<
    string | undefined
  >(undefined);

  const { role } = useAuth();
  const author = useMemo(() => role === "PROFESSOR", [role]);

  const isLoading = dataset.status === "loading" || isPickingFiles;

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

  const exportResultsPdf = async () => {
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

    const viewportId = (toolset.viewports as any[])[0]?.id;
    const screenshot = viewportId
      ? await captureViewportPngDataUrl({
          renderingEngineId,
          fallbackRenderingEngineId: toolset.renderingEngineId,
          viewportId,
        })
      : null;

    const volumeScore =
      typeof diffPct === "number" ? Math.max(0, 100 - (diffPct / Math.max(activeTask.volumeTolerancePct, 0.001)) * 100) : null;
    const centroidScore =
      typeof centroidDiff === "number"
        ? Math.max(0, 100 - (centroidDiff / Math.max(activeTask.centroidToleranceMm, 0.001)) * 100)
        : null;
    const scoreValues = [volumeScore, centroidScore].filter((value): value is number => typeof value === "number");
    const overallScore = scoreValues.length ? scoreValues.reduce((sum, value) => sum + value, 0) / scoreValues.length : null;

    const formatPoint = (point: [number, number, number] | null | undefined) =>
      point ? `${point[0].toFixed(2)}, ${point[1].toFixed(2)}, ${point[2].toFixed(2)}` : "n/a";

    const planeMetrics = [
      {
        viewportId: "SEG_VOLUME",
        label: "Volume match",
        scorePercent: volumeScore,
        shiftErrMm: diffPct,
        angleErrDeg: null,
        candidateOriginText: `${cand.voxelCount} voxels`,
        candidateNormalText: "n/a",
        referenceOriginText: `${ref.voxelCount} voxels`,
        referenceNormalText: "n/a",
      },
      {
        viewportId: "SEG_CENTROID",
        label: "Centroid match",
        scorePercent: centroidScore,
        shiftErrMm: centroidDiff,
        angleErrDeg: null,
        candidateOriginText: formatPoint(cand.centroidMm ?? null),
        candidateNormalText: "n/a",
        referenceOriginText: formatPoint(ref.centroidMm ?? null),
        referenceNormalText: "n/a",
      },
    ];

    const improvementHints = [
      volumeOk === true
        ? "Volume difference is within the accepted tolerance."
        : "Reduce the segmented area to better match the reference volume.",
      centroidOk === true
        ? "Centroid location is within tolerance."
        : "Shift segmentation placement towards the reference centroid.",
      stepResult.passed
        ? "Current segmentation satisfies grading thresholds."
        : stepResult.message ?? "Refine both size and position before resubmission.",
    ];

    const doc = new jsPDF({ unit: "pt", format: "a4" });
    await renderMprPdfReport(doc, {
      title: "Segmentation Test Result",
      subtitle: `${activeCase.title}. ${activeTask.title}`,
      status: stepResult.passed ? "PASS" : "FAIL",
      overallScore,
      mainProblem: stepResult.passed
        ? "Segmentation is within accepted volume and centroid tolerances."
        : stepResult.message ?? "Segmentation differs from the stored reference.",
      biggestDeviation:
        typeof diffPct === "number"
          ? `Volume diff ${diffPct.toFixed(1)}%`
          : typeof centroidDiff === "number"
            ? `Centroid diff ${centroidDiff.toFixed(2)} mm`
            : "n/a",
      weakestPlane: volumeScore !== null && centroidScore !== null
        ? volumeScore <= centroidScore
          ? "Volume match"
          : "Centroid match"
        : "n/a",
      maxRotationError: centroidDiff,
      planeMetrics,
      improvementHints,
      comparison: {
        yourSolutionTitle: "Your solution",
        referenceSolutionTitle: "Reference solution",
        yourCompositeUrl: screenshot ?? undefined,
        referenceCompositeUrl: undefined,
        viewportPairs: [
          {
            viewportId: "SEGMENTATION",
            label: "Segmentation viewport",
            yourSolutionUrl: screenshot ?? undefined,
            referenceSolutionUrl: undefined,
          },
        ],
      },
      technical: {
        testId: SEGMENTATION_TEST.testId,
        caseId: activeCase.caseId,
        taskId: activeTask.taskId,
        viewportId,
        message: stepResult.message,
        originToleranceMm: activeTask.centroidToleranceMm,
        normalToleranceDeg: activeTask.volumeTolerancePct,
        toleranceLabel: `volume +/-${activeTask.volumeTolerancePct}%, centroid +/-${activeTask.centroidToleranceMm} mm`,
      },
    });

    doc.save(`segmentation_${activeCase.caseId}_${activeTask.taskId}.pdf`);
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
    void (async () => {
      setRefs(await loadSegmentationReferences(SEGMENTATION_TEST.testId));
    })();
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

  const requestStepAndReset = (idx: number) => {
    dataset.reset();
    requestStep(idx);
  };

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
      setError(e?.message ?? "Error uploading files.");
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

      // Important: remove base volume from cache so an old dataset is not reused.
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
          setError(e?.message ?? "Error in createAndCacheVolume for segmentation.");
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
            e?.message ?? "Error in createAndCacheDerivedLabelmapVolume."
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
            setError(e?.message ?? "Error in addSegmentations.");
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
                e?.message ?? "Error in addLabelmapRepresentationToViewport."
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
        setError("Viewports are not ready. Segmentation did not initialize.");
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
      "Do you really want to reset? Segmentation and task state will be cleared."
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
        ? "How to work with the Segmentation test"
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
              This page tests segmentation in DICOM datasets. You have 3 steps (Step 1-3), and each step has its own ZIP dataset.
            </div>
            <div className={helpSection + " grid gap-2"}>
              <div className="font-semibold text-zinc-100">Procedure</div>
              <div>1) Select a step on the left.</div>
              <div>2) Click "Start task" and create segmentation.</div>
              <div>3) Click "Submit".</div>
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
          headerTitle="Education - Segmentation test"
          headerSubtitle={`Mode: ${author ? "author" : "student"}.`}
          headerTag="SEG"
          inlineActiveDetails={detailsOpen}
          showStandaloneDetails={false}
          alert={alertNode}
          cases={caseItems}
          activeCaseIndex={stepIndex}
          isLoading={isLoading}
          onSelectCase={(idx) => {
            if (isLoading) return;
            setDetailsOpen(true);
            requestStepAndReset(idx);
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
              onClick={() =>
                help.openHelp(stepResult.status === "submitted" ? "result" : "hint")
              }
            >
              {stepResult.status === "submitted" ? "Result" : "Assignment"}
            </button>
          }
          actions={
            <>
              <button
                className={testingBtnClassName}
                onClick={startTask}
                disabled={!imageIds.length || isLoading}
              >
                Start task
              </button>

              {author ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    className={testingBtnClassName}
                    onClick={() => {
                      void saveRef({
                        acceptedVolumeTolerancePct,
                        acceptedCentroidToleranceMm,
                      });
                    }}
                    disabled={isLoading}
                  >
                    Save reference
                  </button>
                  <button
                    className={testingBtnClassName}
                    onClick={() => {
                      void downloadSegmentationReferences(SEGMENTATION_TEST.testId);
                    }}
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
                          setRefs(await loadSegmentationReferences(SEGMENTATION_TEST.testId));
                          setError(null);
                        } catch (err: any) {
                          setError(err?.message ?? "Error importing JSON.");
                        }
                      }}
                    />
                  </label>
                  <button
                    className={testingBtnClassName}
                    onClick={() => {
                      void (async () => {
                        await clearSegmentationReferences(SEGMENTATION_TEST.testId);
                        setRefs(await loadSegmentationReferences(SEGMENTATION_TEST.testId));
                      })();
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
                  <div className="text-xs font-semibold text-zinc-300">Accepted deviation</div>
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
                <div className="text-xs font-semibold text-zinc-300">Reference</div>
                {refForActive ? (
                  <div className="mt-1 text-xs text-zinc-100">
                    Voxels: {refForActive.voxelCount}
                    {refForActive.centroidMm ? (
                      <span className="ml-2 text-zinc-400">Centroid OK</span>
                    ) : null}
                    <div className="mt-1 text-[11px] text-zinc-400">
                      Tol: objem ±{effectiveVolumeTolerancePct}%, centroid ±{effectiveCentroidToleranceMm} mm
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-zinc-400">
                    Not saved.{" "}
                    {author ? "Create segmentation and save it." : "Ask the author for a reference or import."}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-black/10 p-3">
                <div className="text-xs font-semibold text-zinc-300">Latest segmentation</div>
                {candidate ? (
                  <div className="mt-1 text-xs text-zinc-100">Voxely: {candidate.voxelCount}</div>
                ) : (
                  <div className="mt-1 text-xs text-zinc-400">Nothing yet.</div>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-black/10 p-3">
                <div className="text-xs font-semibold text-zinc-300">Result</div>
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
                  <div className="mt-1 text-xs text-zinc-400">Not submitted yet.</div>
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
                  Upload your own DICOM
                </label>
                <div className="mt-2 text-xs text-zinc-400">
                  {pickedFilesCount ? `Selected files: ${pickedFilesCount}` : "Select .dcm or .zip."}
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
          footerActions={
            <button
              className={testingBtnClassName}
              onClick={submit}
              disabled={!taskStarted || stepResult.status === "submitted" || isLoading || isSubmitting}
            >
              Submit
            </button>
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