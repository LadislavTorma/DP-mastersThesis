import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as csTools from "@cornerstonejs/tools";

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
import { readMprPlanes, readViewportCameras } from "./testing/measuring/mpr";
import { useMeasuringSession, type MeasuringSubmittedCandidate, type StepResult } from "./testing/measuring/useMeasuringSession";
import { useMeasuringViewerReport } from "./testing/measuring/useMeasuringViewerReport";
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

  const [error, setError] = useState<string | null>(null);
  const [acceptedTolerance, setAcceptedTolerance] = useState<number>(activeTask.tolerance);
  const [acceptedLocationToleranceMm, setAcceptedLocationToleranceMm] = useState<number>(activeTask.locationToleranceMm ?? 0);

  const [viewerResetSignal, setViewerResetSignal] = useState(0);

  const [taskStarted, setTaskStarted] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [renderingEngineId, setRenderingEngineId] = useState<string | undefined>(undefined);

  const pendingAutoLoadStepRef = useRef<number | null>(null);
  const { role } = useAuth();
  const author = useMemo(() => role === "PROFESSOR", [role]);

  const isLoading = dataset.status === "loading";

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
  const getViewportCameras = useCallback(() => {
    return readViewportCameras(renderingEngineId, toolset.viewports as any);
  }, [renderingEngineId, toolset.viewports]);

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
    getViewportCameras,
  });

  const viewerReport = useMeasuringViewerReport({
    fallbackRenderingEngineId: toolset.renderingEngineId,
    viewports: toolset.viewports as unknown[],
    toolGroupId: MEASURING_VOLUME_TOOLGROUP.toolGroupId,
    testId: MEASURING_TEST.testId,
    activeCaseId: activeCase.caseId,
    activeCaseTitle: activeCase.title,
    activeTaskId: activeTask.taskId,
    activeTaskTitle: activeTask.title,
    activeTaskUnit: activeTask.unit,
    activeTaskTolerance: effectiveTolerance,
    stepResult,
    refForActive,
    submittedCandidate: submittedCandidate as MeasuringSubmittedCandidate | null,
    effectiveLocationToleranceMm,
  });

  const {
    activeViewportId,
    animationDurationMs,
    applyReferencePlanes,
    clearResultScreenshots,
    exportResultsPdf,
    handleSaveReference,
    handleSubmit,
    isReferencePreviewAnimating,
    isShowingReferencePreview,
    resetPreviewState,
    resetReportState,
    resultScreenshots,
    setActiveViewportId: setViewerReportActiveViewportId,
    setAnimationDurationMs,
    setRenderingEngineId: setViewerReportRenderingEngineId,
  } = viewerReport;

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
    setImageIds([]);
    setSeriesList([]);
    setSelectedSeries(null);
    setTaskStarted(false);
    resetReportState();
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
      resetPreviewState();
      return;
    }

    const index = buildSeriesIndex(dataset.imageIds);
    setSeriesList(index);

    const best = pickDefaultSeries(index);
    setSelectedSeries(best);

    if (best) setImageIds(sortSeriesImageIds(best));
    else setImageIds(dataset.imageIds);

    setTaskStarted(false);
    resetPreviewState();
    setCandidate(null);
    setSubmittedCandidate(null);
    setHasAnnotations(false);
  }, [dataset.imageIds, resetPreviewState, setCandidate, setHasAnnotations, setSubmittedCandidate]);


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

  const onSelectSeries = (seriesInstanceUid: string) => {
    const s = seriesList.find((x) => x.seriesInstanceUid === seriesInstanceUid) ?? null;
    setSelectedSeries(s);

    if (s) setImageIds(sortSeriesImageIds(s));
    else setImageIds([]);

    resetReportState();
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
    resetReportState();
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
      "Do you really want to reset? This will clear the measurement and all settings for this task."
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
    clearResultScreenshots();
    resetPreviewState();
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
    getCloseLabel: (mode) => (mode === "intro" ? "Understood" : "Close"),
    getTitle: (mode) =>
      mode === "intro"
        ? "How to work with the Measuring test"
        : mode === "hint"
          ? `Hint — ${activeCase.title}`
          : `Result — ${activeCase.title}`,
    getSubtitle: (mode) => (mode === "intro" ? "Education → Testing → Measuring" : `${activeTask.title}`),
    renderBody: (mode) => {
      if (mode === "intro") {
        return (
          <>
            <div className={helpSection}>
              This page is a measurement test (Length / CobbAngle / ROI). It contains 3 steps (Step 1-3), and each step has its own ZIP dataset.
            </div>
            <div className={helpSection + " grid gap-2"}>
              <div className="font-semibold text-zinc-100">Workflow</div>
              <div>1) Select a step on the left.</div>
              <div>2) Load the dataset ZIP for that step.</div>
              <div>3) Click "Start task" and perform the measurement with the correct tool.</div>
              <div>4) Click "Submit".</div>
            </div>
            <div className={helpSection + " grid gap-2"}>
              <div className="font-semibold text-zinc-100">What is evaluated</div>
              <div>- correct plane or orientation, if required</div>
              <div>- measurement value versus the reference within tolerance</div>
              <div>- measurement location, if location tolerance is enabled</div>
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
          activeViewportId={activeViewportId}
          resultScreenshots={resultScreenshots ?? undefined}
          isShowingReferencePreview={isShowingReferencePreview}
          isReferencePreviewAnimating={isReferencePreviewAnimating}
          onApplyReference={() => {
            void applyReferencePlanes();
          }}
          onExportPdf={() => {
            void exportResultsPdf();
          }}
        />
      );
    },
  });

  useEffect(() => {
    openResultRef.current = () => help.openHelp("result");
  }, [help]);

  const handleViewportInfo = useCallback((info: { renderingEngineId?: string }) => {
    if (info.renderingEngineId) {
      setRenderingEngineId(info.renderingEngineId);
      setViewerReportRenderingEngineId(info.renderingEngineId);
    }
  }, [setViewerReportRenderingEngineId]);

  const handleViewportActivated = useCallback((viewportId?: string) => {
    setViewerReportActiveViewportId(viewportId);
  }, [setViewerReportActiveViewportId]);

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
          headerTitle="Education - Measuring test"
          headerSubtitle={`Mode: ${author ? "author" : "student"}.`}
          headerTag="MEAS"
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
              onClick={() => help.openHelp(stepResult.status === "submitted" ? "result" : "hint")}
            >
              {stepResult.status === "submitted" ? "Result" : "Assignment"}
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
                      void handleSaveReference(
                        saveRef,
                        acceptedTolerance,
                        activeTask.locationToleranceMm ? acceptedLocationToleranceMm : undefined
                      )
                    }
                    disabled={!candidate || isLoading}
                  >
                    Save reference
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
                          setError(err?.message ?? "Failed to import JSON.");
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
                  <div className="text-xs font-semibold text-zinc-300">Accepted tolerance</div>
                  <div className="mt-2 grid gap-2">
                    <label className="grid gap-1 text-xs text-zinc-300">
                      Value ({activeTask.unit})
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
                        Location (mm)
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
                <div className="text-xs font-semibold text-zinc-300">Reference</div>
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
                      Tolerance: +/-{effectiveTolerance} {activeTask.unit}
                      {effectiveLocationToleranceMm ? `, location +/-${effectiveLocationToleranceMm} mm` : ""}
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-zinc-400">
                    Not saved. {author ? "Create a measurement and save it." : "Ask the author for a reference or import one."}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-black/10 p-3">
                <div className="text-xs font-semibold text-zinc-300">Latest measurement</div>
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
                    <span className="ml-2 text-zinc-300">
                      {stepResult.measured?.toFixed(2)} {stepResult.unit}
                    </span>
                    <div className="mt-1 text-[11px] text-zinc-400">{stepResult.message}</div>
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-zinc-400">Not submitted yet.</div>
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
            <>
              {stepResult.status === "submitted" && refForActive ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    className={testingBtnClassName + " justify-center"}
                    onClick={() => {
                      void applyReferencePlanes();
                    }}
                    disabled={isReferencePreviewAnimating || isLoading}
                  >
                    {isReferencePreviewAnimating
                      ? "Animating..."
                      : isShowingReferencePreview
                        ? "Restore"
                        : "Animation"}
                  </button>

                  <select
                    className={field}
                    value={animationDurationMs}
                    onChange={(e) => setAnimationDurationMs(Number(e.target.value) || 40000)}
                    disabled={isReferencePreviewAnimating || isLoading}
                    aria-label="Animation duration in milliseconds"
                  >
                    {[4000, 6000, 8000, 10000, 15000, 20000, 30000, 40000, 50000].map((duration) => (
                      <option key={duration} value={duration}>
                        {duration} ms
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <button
                className={testingBtnClassName}
                onClick={() => {
                  void handleSubmit(submit);
                }}
                disabled={!taskStarted || stepResult.status === "submitted" || isLoading || isSubmitting}
              >
                Submit
              </button>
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
              onViewportInfo={handleViewportInfo}
              onViewportActivated={handleViewportActivated}
              onMeasurementChange={onMeasurementChange}
            />
          </div>
        </div>
      </div>
    </>
  );
}
