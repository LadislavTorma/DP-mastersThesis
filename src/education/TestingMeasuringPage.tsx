import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Enums, getRenderingEngine } from "@cornerstonejs/core";
import { Enums as csToolsEnums } from "@cornerstonejs/tools";
import { eventTarget } from "@cornerstonejs/core";

import DynamicLayout from "../viewer/DCMviewer/DynamicLayout";
import { handleFileUpload } from "../viewer/DCMloader/loadFromFileUtils";
import { createToolGroup, activateTool } from "../viewer/DCMviewer/ToolService";
import { defaultToolGroups } from "../viewer/DCMviewer/DefaultToolGroups";
import { mpr3dPrimaryLayout } from "../viewer/DCMviewer/mpr3dPrimaryLayout";
import {
  buildSeriesIndex,
  pickDefaultSeries,
  sortSeriesImageIds,
  type SeriesRecord,
} from "../viewer/study/studyManager";

import TestingMeasuringToolbar from "./TestingMeasuringToolbar";
import { MEASURING_TEST } from "./measuringTest/measuringTestConfig";
import {
  clearReferences,
  downloadReferencesJson,
  importReferencesJsonFile,
  loadReferences,
  saveReference,
  type ReferenceMap,
} from "./measuringTest/measuringTestStorage";
import {
  extractCandidate,
  normalizeViewportOrientationFromId,
  pointsMatchWithinTolerance,
  type MeasurementCandidate,
} from "./measuringTest/extractMeasurement";

// IDs pre Cornerstone: musia byť konzistentné naprieč viewer kódom.
const RENDERING_ENGINE_ID = "myRenderingEngine";
const VOLUME_ID = "cornerstoneStreamingImageVolume:measuringVolume";

// UI tokeny
const card =
  "rounded-2xl border border-white/10 bg-white/[0.04] shadow-lg shadow-black/30";
const btn =
  "inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-zinc-100 hover:bg-white/[0.08] active:bg-white/[0.10] transition disabled:opacity-40 disabled:pointer-events-none";
const field =
  "w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-zinc-100 outline-none focus:ring-2 focus:ring-white/10";

const colorsByOrientation: Record<string, string> = {
  axial: "rgb(191,33,47)",
  sagittal: "rgb(0,111,60)",
  coronal: "rgb(38,75,150)",
};

const normalizeOrientationKey = (
  orientation: Enums.OrientationAxis | string | undefined,
  viewportId?: string
): keyof typeof colorsByOrientation | undefined => {
  if (orientation === Enums.OrientationAxis.AXIAL || orientation === "AXIAL" || orientation === "axial") {
    return "axial";
  }
  if (
    orientation === Enums.OrientationAxis.SAGITTAL ||
    orientation === "SAGITTAL" ||
    orientation === "sagittal"
  ) {
    return "sagittal";
  }
  if (
    orientation === Enums.OrientationAxis.CORONAL ||
    orientation === "CORONAL" ||
    orientation === "coronal"
  ) {
    return "coronal";
  }
  if (viewportId) {
    const id = viewportId.toLowerCase();
    if (id.includes("axial")) return "axial";
    if (id.includes("sagittal")) return "sagittal";
    if (id.includes("coronal")) return "coronal";
  }
  return undefined;
};

function resolveAssetUrl(path: string) {
  const base = import.meta.env.BASE_URL || "/";
  const baseUrl = new URL(base, window.location.origin);
  return new URL(path, baseUrl).toString();
}

type StepStatus = "todo" | "inProgress" | "submitted";

type StepResult = {
  status: StepStatus;
  tries: number;
  measured?: number;
  unit?: string;
  passed?: boolean;
  message?: string;
};

// Tool group pre MPR (volume) s MPR lines + meracie nástroje.
const MEASURING_VOLUME_TOOLGROUP = {
  toolGroupId: "MEASURING_VOLUME_TOOLGROUP",
  tools: [
    {
      key: "Pan",
      tooltype: "active",
      options: { bindings: [{ mouseButton: csToolsEnums.MouseBindings.Auxiliary }] },
    },
    {
      key: "Zoom",
      tooltype: "active",
      options: {
        bindings: [
          {
            mouseButton: csToolsEnums.MouseBindings.Wheel,
            modifierKey: csToolsEnums.KeyboardBindings.Ctrl,
          },
        ],
      },
    },
    {
      key: "WindowLevel",
      tooltype: "active",
      options: { bindings: [{ mouseButton: csToolsEnums.MouseBindings.Secondary }] },
    },
    {
      key: "StackScroll",
      tooltype: "active",
      options: { bindings: [{ mouseButton: csToolsEnums.MouseBindings.Wheel }] },
    },
    {
      key: "MprLines",
      tooltype: "active",
      options: {
        bindings: [
          {
            mouseButton: csToolsEnums.MouseBindings.Primary,
            modifierKey: csToolsEnums.KeyboardBindings.Shift,
          },
        ],
        getReferenceLineColor(viewportId: string, renderingEngineId?: string): string {
          const keyFromId = normalizeOrientationKey(undefined, viewportId);
          if (keyFromId) return colorsByOrientation[keyFromId];

          const renderingEngine = getRenderingEngine(renderingEngineId ?? RENDERING_ENGINE_ID);
          if (!renderingEngine) return "black";
          const viewport = renderingEngine.getViewport(viewportId);
          const orientation = (viewport as any)?.options?.orientation as
            | Enums.OrientationAxis
            | string
            | undefined;
          const key = normalizeOrientationKey(orientation, viewportId);
          return (key && colorsByOrientation[key]) ?? "black";
        },
      },
    },
    // Meracie nástroje necháme ako passive, aktivujú sa cez toolbar.
    { key: "Length", tooltype: "passive" },
    { key: "CobbAngle", tooltype: "passive" },
    { key: "Bidirectional", tooltype: "passive" },
    { key: "RectangleROI", tooltype: "passive" },
    { key: "EllipticalROI", tooltype: "passive" },
    { key: "Probe", tooltype: "passive" },
  ],
} as const;

function getInitialResults(): Record<string, StepResult> {
  const out: Record<string, StepResult> = {};
  for (const c of MEASURING_TEST.cases) {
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
  const navigate = useNavigate();
  const [stepIndex, setStepIndex] = useState<number>(0);
  const activeCase = MEASURING_TEST.cases[stepIndex];
  const activeTask = activeCase.tasks[0];

  const [refs, setRefs] = useState<ReferenceMap>({});
  const [results, setResults] = useState<Record<string, StepResult>>(getInitialResults());

  const [imageIds, setImageIds] = useState<string[]>([]);
  const [seriesList, setSeriesList] = useState<SeriesRecord[]>([]);
  const [selectedSeries, setSelectedSeries] = useState<SeriesRecord | null>(null);
  const [pickedFilesCount, setPickedFilesCount] = useState<number>(0);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [taskStarted, setTaskStarted] = useState(false);
  const [candidate, setCandidate] = useState<MeasurementCandidate | null>(null);
  const [showHelp, setShowHelp] = useState(true);

  const toolGroupsCreatedRef = useRef(false);
  const author = useMemo(() => isAuthorMode(), []);

  const viewports = useMemo(() => {
    return mpr3dPrimaryLayout.map((vp) => {
      if (vp.viewportType === Enums.ViewportType.VOLUME_3D) return vp;
      return { ...vp, toolGroup: MEASURING_VOLUME_TOOLGROUP.toolGroupId };
    });
  }, []);

  useEffect(() => {
    const ensureReferences = async () => {
      const existing = loadReferences(MEASURING_TEST);
      if (existing && Object.keys(existing).length > 0) {
        setRefs(existing);
        return;
      }

      try {
        const url = resolveAssetUrl("references/measuring_exam_1.references.json");
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) {
          setRefs(existing);
          return;
        }

        const blob = await res.blob();
        const file = new File([blob], "measuring_exam_1.references.json", {
          type: "application/json",
        });

        await importReferencesJsonFile(MEASURING_TEST, file);
        setRefs(loadReferences(MEASURING_TEST));
      } catch {
        setRefs(existing);
      }
    };

    void ensureReferences();
  }, []);

  useEffect(() => {
    if (!imageIds.length) return;
    if (toolGroupsCreatedRef.current) return;

    createToolGroup(MEASURING_VOLUME_TOOLGROUP as any, VOLUME_ID);
    createToolGroup(defaultToolGroups.volume3dToolGroup, VOLUME_ID);
    toolGroupsCreatedRef.current = true;
  }, [imageIds]);

  useEffect(() => {
    const eventName =
      (csToolsEnums as any)?.Events?.ANNOTATION_COMPLETED ?? "CORNERSTONE_TOOLS_ANNOTATION_COMPLETED";

    const handler = (evt: Event) => {
      const detail = (evt as any).detail;
      const c = extractCandidate(detail, taskStarted ? activeTask.toolKey : undefined);
      if (!c) return;

      setCandidate(c);
      setError(null);
    };

    eventTarget.addEventListener(eventName, handler);
    return () => eventTarget.removeEventListener(eventName, handler);
  }, [activeTask.toolKey, taskStarted]);

  const loadCaseDataset = async () => {
    setError(null);
    setIsLoading(true);

    try {
      const url = resolveAssetUrl(activeCase.assetPath);
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) {
        throw new Error(
          `Dataset sa nenašiel (${res.status}). Skontroluj, či existuje ${activeCase.assetPath} v public priečinku.`
        );
      }

      const contentType = res.headers.get("content-type") ?? "";
      if (contentType.includes("text/html")) {
        throw new Error(
          `Server vrátil HTML namiesto ZIPu (${url}). Skontroluj, či súbor existuje v public a či sa správne servuje.`
        );
      }
      const blob = await res.blob();
      const file = new File([blob], `${activeCase.caseId}.zip`, { type: "application/zip" });

      const ids = await handleFileUpload(file);
      if (!ids?.length) throw new Error("Dataset je prázdny alebo sa nedal spracovať.");

      const index = buildSeriesIndex(ids);
      setSeriesList(index);

      const best = pickDefaultSeries(index);
      setSelectedSeries(best);

      if (best) setImageIds(sortSeriesImageIds(best));
      else setImageIds(ids);

      setTaskStarted(false);
      setCandidate(null);
    } catch (e: any) {
      setError(e?.message ?? "Chyba pri načítaní datasetu.");
    } finally {
      setIsLoading(false);
    }
  };

  const onPickFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    setPickedFilesCount(files.length);
    setError(null);
    setIsLoading(true);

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
    } catch (e: any) {
      setError(e?.message ?? "Chyba pri nahratí súborov.");
    } finally {
      setIsLoading(false);
    }
  };

  const onSelectSeries = (seriesInstanceUid: string) => {
    const s = seriesList.find((x) => x.seriesInstanceUid === seriesInstanceUid) ?? null;
    setSelectedSeries(s);

    if (s) setImageIds(sortSeriesImageIds(s));
    else setImageIds([]);

    toolGroupsCreatedRef.current = false;
    setCandidate(null);
    setTaskStarted(false);
  };

  const stepKey = `${activeCase.caseId}:${activeTask.taskId}`;
  const stepResult = results[stepKey] ?? { status: "todo", tries: 0 };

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

  const evalCandidate = () => {
    if (!candidate) {
      setError("Najprv sprav meranie, potom Submit.");
      return;
    }
    if (candidate.toolKey !== activeTask.toolKey) {
      setError(`Použi tool ${activeTask.toolKey}. Teraz si spravil ${candidate.toolKey}.`);
      return;
    }

    const currentRefs = loadReferences(MEASURING_TEST);
    const ref = currentRefs?.[activeCase.caseId]?.[activeTask.taskId];

    let passed = true;
    let msg = "OK";

    if (activeTask.requiredOrientation !== "ANY") {
      const actual = candidate.viewportOrientation ?? normalizeViewportOrientationFromId(candidate.viewportId);
      if (actual !== activeTask.requiredOrientation) {
        passed = false;
        msg = `Zlá rovina. Očakáva sa ${activeTask.requiredOrientation}, meral si ${actual}.`;
      }
    }

    if (passed && ref) {
      const diff = Math.abs(candidate.value - ref.value);
      if (diff > activeTask.tolerance) {
        passed = false;
        msg = `Mimo tolerancie. Rozdiel ${diff.toFixed(2)} ${activeTask.unit}, tolerancia ${activeTask.tolerance} ${activeTask.unit}.`;
      }

      if (passed && activeTask.locationToleranceMm && ref.pointsWorld && candidate.pointsWorld) {
        const ok = pointsMatchWithinTolerance(candidate.pointsWorld, ref.pointsWorld, activeTask.locationToleranceMm);
        if (!ok) {
          passed = false;
          msg = `Meranie je pravdepodobne na inom mieste. Skús kliknúť bližšie k cieľu.`;
        }
      }
    }

    if (passed && !ref) {
      msg = author
        ? "Bez referencie (author) — môžeš ju uložiť cez Save reference."
        : "OK (bez referencie)";
    }

    setResults((prev) => ({
      ...prev,
      [stepKey]: {
        status: "submitted",
        tries: (prev[stepKey]?.tries ?? 0) + 1,
        measured: candidate.value,
        unit: candidate.unit,
        passed,
        message: msg,
      },
    }));

    setTaskStarted(false);
  };

  const saveRef = () => {
    if (!candidate) {
      setError("Najprv sprav meranie, potom ulož referenciu.");
      return;
    }
    if (candidate.toolKey !== activeTask.toolKey) {
      setError(`Referencia musí byť spravená s toolom ${activeTask.toolKey}.`);
      return;
    }

    saveReference(MEASURING_TEST, activeCase.caseId, activeTask.taskId, {
      toolKey: candidate.toolKey,
      value: candidate.value,
      unit: candidate.unit,
      pointsWorld: candidate.pointsWorld,
      viewportOrientation: candidate.viewportOrientation ?? "UNKNOWN",
    });

    setRefs(loadReferences(MEASURING_TEST));
    setError(null);
  };

  const goNext = () => {
    const next = Math.min(stepIndex + 1, MEASURING_TEST.cases.length - 1);
    setStepIndex(next);
  };

  const goPrev = () => {
    const prev = Math.max(stepIndex - 1, 0);
    setStepIndex(prev);
  };

  useEffect(() => {
    setImageIds([]);
    setSeriesList([]);
    setSelectedSeries(null);
    setPickedFilesCount(0);
    setError(null);
    setCandidate(null);
    setTaskStarted(false);
    toolGroupsCreatedRef.current = false;
  }, [stepIndex]);

  useEffect(() => {
    void loadCaseDataset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCase.assetPath]);

  const refForActive = refs?.[activeCase.caseId]?.[activeTask.taskId];

  return (
    <div
      className={`${card} h-full min-h-0 overflow-hidden`}
      style={{ display: "grid", gridTemplateColumns: "380px 1fr" }}
    >
      {showHelp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-white/10 bg-zinc-900/95 p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-lg font-semibold text-zinc-100">Ako pracovať s Measuring testom</div>
                <div className="mt-1 text-sm text-zinc-400">Krátke pokyny pre úspešné vyhodnotenie merania.</div>
              </div>
              <button className={btn} onClick={() => setShowHelp(false)}>Zavrieť</button>
            </div>

            <div className="mt-5 grid gap-4 text-sm text-zinc-200">
              <ol className="list-decimal pl-5 space-y-2">
                <li>Vyber úlohu vľavo. Dataset sa načíta automaticky.</li>
                <li>Klikni <strong>Start task</strong> a použi správny nástroj (napr. Length).</li>
                <li>Meraj v správnej rovine (ak je požadovaná).</li>
                <li>Klikni <strong>Submit</strong> a skontroluj výsledok (OK/FAIL).</li>
              </ol>
              <div className="rounded-xl border border-white/10 bg-black/20 p-3 text-xs text-zinc-300">
                Tipy: <strong>Wheel</strong> = scroll slice, <strong>Right click</strong> = Window/Level,
                <strong> Ctrl + Wheel</strong> = Zoom, <strong>Shift + drag</strong> = MPR lines.
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between">
              <label className="text-xs text-zinc-400">
                <input
                  type="checkbox"
                  className="mr-2 align-middle"
                  checked={!showHelp}
                  onChange={(e) => setShowHelp(!e.target.checked)}
                />
                Už mi to neukazuj pri otvorení
              </label>
              <button className={btn} onClick={() => setShowHelp(false)}>Rozumiem</button>
            </div>
          </div>
        </div>
      )}
      <div className="h-full min-h-0 overflow-auto border-r border-white/10 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-zinc-50">
              Education. Testing. Measuring
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              Test režim. 3 úlohy, 3 ZIPy. Režim: {author ? "author" : "student"}.
            </div>
          </div>

          <span className="rounded-md border border-white/10 bg-black/20 px-2 py-1 text-[11px] text-zinc-300">
            MPR
          </span>
        </div>

        {error ? (
          <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
            {error}
          </div>
        ) : null}

        <div className="mt-5 grid gap-3">
          <div className="text-xs font-semibold text-zinc-300">Úlohy</div>

          <div className="grid gap-2">
            {MEASURING_TEST.cases.map((c, idx) => {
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

              const badgeClass =
                badge === "OK"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-100"
                  : badge === "FAIL"
                    ? "border-red-500/30 bg-red-500/10 text-red-100"
                    : "border-white/10 bg-black/20 text-zinc-300";

              return (
                <button
                  key={c.caseId}
                  className={
                    "w-full rounded-xl border border-white/10 bg-black/10 p-3 text-left hover:bg-white/[0.06] transition " +
                    (idx === stepIndex ? "ring-2 ring-white/10" : "")
                  }
                  onClick={() => setStepIndex(idx)}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-zinc-100">{c.title}</div>
                    <span className={"rounded-md border px-2 py-0.5 text-[11px] " + badgeClass}>
                      {badge}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-zinc-400">{c.tasks[0].title}</div>
                </button>
              );
            })}
          </div>

          <div className="mt-2 grid gap-2 rounded-xl border border-white/10 bg-black/10 p-3">
            <div className="text-sm font-semibold text-zinc-100">
              {activeCase.title}. {activeTask.title}
            </div>
            <div className="text-xs text-zinc-400">{activeTask.hint}</div>

            <div className="mt-2 grid gap-2">
              <div className="grid grid-cols-2 gap-2">
                <button className={btn} onClick={goPrev} disabled={stepIndex === 0}>
                  Predošlé
                </button>
                <button
                  className={btn}
                  onClick={goNext}
                  disabled={stepIndex === MEASURING_TEST.cases.length - 1}
                >
                  Ďalšie
                </button>
              </div>

              <button className={btn} onClick={startTask} disabled={!imageIds.length || isLoading}>
                Start task
              </button>

              <button className={btn} onClick={evalCandidate} disabled={!taskStarted || isLoading}>
                Submit
              </button>

              {author ? (
                <div className="grid grid-cols-2 gap-2">
                  <button className={btn} onClick={saveRef} disabled={!candidate}>
                    Uložiť referenciu
                  </button>
                  <button className={btn} onClick={() => downloadReferencesJson(MEASURING_TEST)}>
                    Export JSON
                  </button>
                </div>
              ) : null}

              {author ? (
                <div className="grid grid-cols-2 gap-2">
                  <label className={btn + " cursor-pointer"}>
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
                    className={btn}
                    onClick={() => {
                      clearReferences(MEASURING_TEST);
                      setRefs(loadReferences(MEASURING_TEST));
                    }}
                  >
                    Clear refs
                  </button>
                </div>
              ) : null}

              <div className="mt-2 rounded-xl border border-white/10 bg-black/10 p-3">
                <div className="text-xs font-semibold text-zinc-300">Referencia</div>
                {refForActive ? (
                  <div className="mt-1 text-xs text-zinc-100">
                    {refForActive.value.toFixed(2)} {activeTask.unit}
                    <span className="ml-2 text-zinc-400">
                      ({refForActive.toolKey}, {refForActive.viewportOrientation ?? "UNKNOWN"})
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
                      Viewport: {candidate.viewportId ?? "unknown"} ({candidate.viewportOrientation ?? "UNKNOWN"})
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
                />
                <label htmlFor="dicom-upload-measuring" className={btn + " mt-2 cursor-pointer select-none"}>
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
                  >
                    {seriesList.map((s) => (
                            <option key={s.seriesInstanceUid} value={s.seriesInstanceUid}>
                              {(s.modality ?? "NA").toUpperCase()} | {s.instances.length} | {s.seriesKind}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <button
                className={btn + " mt-4"}
                onClick={() => navigate("/education/testing")}
              >
                Ukončiť testovanie
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="h-full min-h-0" style={{ display: "grid", gridTemplateColumns: "56px 1fr" }}>
        <div className="border-r border-white/10 p-2">
          <TestingMeasuringToolbar
            toolGroupId={MEASURING_VOLUME_TOOLGROUP.toolGroupId}
            requiredToolKey={activeTask.toolKey}
          />
        </div>

        <div className="h-full min-h-0">
          {!imageIds.length ? (
            <div className="h-full flex items-center justify-center text-sm text-zinc-400">
              Najprv načítaj dataset alebo nahraj vlastné DICOM súbory.
            </div>
          ) : (
            <DynamicLayout
              renderingEngineId={RENDERING_ENGINE_ID}
              volumeId={VOLUME_ID}
              imageIds={imageIds}
              viewports={viewports as any}
            />
          )}
        </div>
      </div>
    </div>
  );
}
