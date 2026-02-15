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

import { MEASURING_TEST, MEASURING_TEST_CONFIG } from "./testing/measuring/measuringConfig";
import { MEASURING_VOLUME_TOOLGROUP, useMeasuringToolset } from "./testing/measuring/MeasuringToolset";
import type { MeasurementCandidate } from "./testing/measuring/measuringCandidate";
import MeasuringHintPanel from "./testing/measuring/MeasuringHintPanel";
import MeasuringResultPanel from "./testing/measuring/MeasuringResultPanel";
import { readMprPlanes } from "./testing/measuring/mpr";
import { useMeasuringSession, type StepResult } from "./testing/measuring/useMeasuringSession";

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

function isAuthorMode(): boolean {
  const sp = new URLSearchParams(window.location.search);
  return sp.get("author") === "1";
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

  const [viewerResetSignal, setViewerResetSignal] = useState(0);

  const [taskStarted, setTaskStarted] = useState(false);
  const [renderingEngineId, setRenderingEngineId] = useState<string | undefined>(undefined);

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

  useEffect(() => {
    setRefs(loadReferences(MEASURING_TEST));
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

              <button className={testingBtnClassName} onClick={submit} disabled={!taskStarted || isLoading}>
                Submit
              </button>

              {author ? (
                <div className="grid grid-cols-2 gap-2">
                  <button className={testingBtnClassName} onClick={saveRef} disabled={!candidate || isLoading}>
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
