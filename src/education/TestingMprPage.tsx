import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import TestingMeasuringToolbar from "./TestingMeasuringToolbar";

import TestingLeftPanel, { testingBtnClassName } from "./testing/core/TestingLeftPanel";
import TestingViewer from "./testing/core/TestingViewer";
import { useDatasetLoader } from "./testing/core/useDatasetLoader";
import { useTestingHelpModal } from "./testing/core/useTestingHelpModal";

import { MPR_TEST, MPR_TEST_CONFIG } from "./testing/mpr/mprConfig";
import { MEASURING_VOLUME_TOOLGROUP, useMeasuringToolset } from "./testing/measuring/MeasuringToolset";
import MprHintPanel from "./testing/mpr/MprHintPanel";
import MprResultPanel from "./testing/mpr/MprResultPanel";
import { readMprPlanes } from "./testing/measuring/mpr";
import { useMprSession, type StepResult } from "./testing/mpr/useMprSession";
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

function isAuthorMode(): boolean {
  const sp = new URLSearchParams(window.location.search);
  return sp.get("author") === "1";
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

  const [pickedFilesCount, setPickedFilesCount] = useState<number>(0);
  const [isPickingFiles, setIsPickingFiles] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [viewerResetSignal, setViewerResetSignal] = useState(0);
  const [taskStarted, setTaskStarted] = useState(false);
  const [renderingEngineId, setRenderingEngineId] = useState<string | undefined>(undefined);
  const [activeViewportId, setActiveViewportId] = useState<string | undefined>(undefined);

  const pendingAutoLoadStepRef = useRef<number | null>(null);
  const author = useMemo(() => isAuthorMode(), []);

  const isLoading = dataset.status === "loading" || isPickingFiles;
  const uiError = error ?? dataset.error ?? null;

  const stepKey = `${activeCase.caseId}:${activeTask.taskId}`;
  const stepResult = results[stepKey] ?? { status: "todo", tries: 0 };
  const refForActive = refs?.[activeCase.caseId]?.[activeTask.taskId];

  const openResultRef = useRef<() => void>(() => {});
  const getMprPlanes = useCallback(() => {
    return readMprPlanes(renderingEngineId, toolset.viewports as any);
  }, [renderingEngineId, toolset.viewports]);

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

  useEffect(() => {
    setRefs(loadMprReferences(MPR_TEST.testId));
  }, []);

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
    setCandidate(null);
    setError(null);
    setResults((prev) => ({
      ...prev,
      [stepKey]: { ...stepResult, status: "inProgress", message: undefined },
    }));
  };

  const helpSection = "rounded-xl border border-white/10 bg-black/20 p-3";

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
                  Predosle
                </button>
                <button
                  className={testingBtnClassName}
                  onClick={goNext}
                  disabled={stepIndex === MPR_TEST_CONFIG.cases.length - 1 || isLoading}
                >
                  Dalsie
                </button>
              </div>

              <button className={testingBtnClassName} onClick={startTask} disabled={!imageIds.length || isLoading}>
                Start task
              </button>

              <button className={testingBtnClassName} onClick={submit} disabled={!taskStarted || isLoading}>
                Submit
              </button>

              {author ? (
                <div className="grid grid-cols-2 gap-2">
                  <button className={testingBtnClassName} onClick={saveRef} disabled={isLoading}>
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
              <div className="mt-2 rounded-xl border border-white/10 bg-black/10 p-3">
                <div className="text-xs font-semibold text-zinc-300">Referencia</div>
                {refForActive ? (
                  <div className="mt-1 text-xs text-zinc-100">
                    MPR planes: {refForActive.mprPlanes?.length ?? 0}
                    {refForActive.viewportId ? <span className="ml-2 text-zinc-400">({refForActive.viewportId})</span> : null}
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

              <div className="mt-3">
                <div className="text-xs font-semibold text-zinc-300">Upload (fallback)</div>
                <input
                  id="dicom-upload-mpr"
                  type="file"
                  multiple
                  accept=".dcm,.zip,application/dicom"
                  onChange={onPickFiles}
                  className="sr-only"
                  disabled={isLoading}
                />
                <label
                  htmlFor="dicom-upload-mpr"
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
