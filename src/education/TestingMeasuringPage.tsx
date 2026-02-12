import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Enums, getRenderingEngine } from "@cornerstonejs/core";
import { Enums as csToolsEnums, annotation } from "@cornerstonejs/tools";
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
import TestingHelpModal from "./TestingHelpModal";
import { MEASURING_TEST } from "./measuringTest/measuringTestConfig";
import type { OrientationRequirement } from "./measuringTest/measuringTestConfig";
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

type DebugBreakdown = {
  valueCheck?: {
    ok: boolean;
    measured: number;
    reference?: number;
    diff?: number;
    tolerance: number;
    unit: string;
    range?: { min: number; max: number };
  };
  orientationCheck?: {
    ok: boolean;
    expected: OrientationRequirement;
    actual?: string;
  };
  locationCheck?: {
    ok: boolean;
    toleranceMm: number;
  };
  mprPlanes?: {
    current: {
      viewportId: string;
      origin: number[] | null;
      normal: number[] | null;
    }[];
    reference?: {
      viewportId: string;
      origin: number[] | null;
      normal: number[] | null;
    }[];
  };
};

type StepResult = {
  status: StepStatus;
  tries: number;
  measured?: number;
  unit?: string;
  passed?: boolean;
  message?: string;
  debugBreakdown?: DebugBreakdown;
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
  const [showHint, setShowHint] = useState(false);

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
      const url = activeCase.assetPath;
      console.log("resolvedZipUrl:", url);

      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) {
        throw new Error(
          `Dataset sa nenašiel (${res.status}). Skontroluj, či existuje ${activeCase.assetPath} v public priečinku.`
        );
      }

      const contentType = res.headers.get("content-type") ?? "";
      if (contentType.includes("text/html")) {
        console.warn("Server returned HTML instead of ZIP", { url: res.url ?? url, contentType });
        throw new Error(
          `Server vrátil HTML namiesto ZIPu. Skontroluj, či súbor existuje v public a či sa správne servuje.`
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
  const stepResult: StepResult = results[stepKey] ?? { status: "todo", tries: 0 };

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

    console.groupCollapsed("[MEASURING_TEST] evaluate submission");
    console.log("caseId:", activeCase.caseId);
    console.log("taskId:", activeTask.taskId);
    console.log("toolKey:", activeTask.toolKey);
    console.log("valueKind:", activeTask.valueKind);
    console.log("requiredOrientation:", activeTask.requiredOrientation);
    console.log("tolerance:", activeTask.tolerance, activeTask.unit);
    console.log("locationToleranceMm:", activeTask.locationToleranceMm ?? "n/a");
    console.log("measured:", {
      value: candidate.value,
      unit: candidate.unit,
      toolKey: candidate.toolKey,
      viewportId: candidate.viewportId,
      orientation: candidate.viewportOrientation ?? "UNKNOWN",
      pointsWorld: candidate.pointsWorld ?? null,
    });

    const getMprPlanes = () => {
      const renderingEngine = getRenderingEngine(RENDERING_ENGINE_ID);
      if (!renderingEngine) return null;
      const planeIds = ["CT_AXIAL", "CT_SAGITTAL", "CT_CORONAL"] as const;
      return planeIds.map((id) => {
        const vp: any = renderingEngine.getViewport(id);
        const camera = vp?.getCamera?.();
        return {
          viewportId: id,
          origin: camera?.focalPoint ?? null,
          normal: camera?.viewPlaneNormal ?? null,
        };
      });
    };

    const mprPlanesCurrent = getMprPlanes();
    console.log("mprPlanes:", mprPlanesCurrent ?? "renderingEngine not found");

    const currentRefs = loadReferences(MEASURING_TEST);
    const ref = currentRefs?.[activeCase.caseId]?.[activeTask.taskId];
    console.log("reference:", ref ?? "none");

    let passed = true;
    let msg = "OK";
    let orientationCheck: DebugBreakdown["orientationCheck"] | undefined;
    let valueCheck: DebugBreakdown["valueCheck"] | undefined;
    let locationCheck: DebugBreakdown["locationCheck"] | undefined;

    if (activeTask.requiredOrientation !== "ANY") {
      const actual = candidate.viewportOrientation ?? normalizeViewportOrientationFromId(candidate.viewportId);
      if (actual !== activeTask.requiredOrientation) {
        passed = false;
        msg = `Zlá rovina. Očakáva sa ${activeTask.requiredOrientation}, meral si ${actual}.`;
      }
      orientationCheck = {
        ok: actual === activeTask.requiredOrientation,
        expected: activeTask.requiredOrientation,
        actual,
      };
      console.log("orientationCheck:", {
        expected: activeTask.requiredOrientation,
        actual,
        passed,
      });
    }

    if (passed && ref) {
      const diff = Math.abs(candidate.value - ref.value);
      const ok = diff <= activeTask.tolerance;
      valueCheck = {
        ok,
        measured: candidate.value,
        reference: ref.value,
        diff,
        tolerance: activeTask.tolerance,
        unit: activeTask.unit,
        range: { min: ref.value - activeTask.tolerance, max: ref.value + activeTask.tolerance },
      };
      console.log("valueCheck:", {
        measured: candidate.value,
        reference: ref.value,
        diff,
        tolerance: activeTask.tolerance,
        unit: activeTask.unit,
      });
      if (!ok) {
        passed = false;
        msg = `Mimo tolerancie. Rozdiel ${diff.toFixed(2)} ${activeTask.unit}, tolerancia ${activeTask.tolerance} ${activeTask.unit}.`;
      }

      if (passed && activeTask.locationToleranceMm && ref.pointsWorld && candidate.pointsWorld) {
        const ok = pointsMatchWithinTolerance(candidate.pointsWorld, ref.pointsWorld, activeTask.locationToleranceMm);
        locationCheck = {
          ok,
          toleranceMm: activeTask.locationToleranceMm,
        };
        console.log("locationCheck:", {
          ok,
          toleranceMm: activeTask.locationToleranceMm,
          candidatePointsWorld: candidate.pointsWorld,
          referencePointsWorld: ref.pointsWorld,
        });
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
      valueCheck = {
        ok: true,
        measured: candidate.value,
        tolerance: activeTask.tolerance,
        unit: activeTask.unit,
      };
    }

    console.log("result:", { passed, message: msg });
    console.groupEnd();

    setResults((prev) => ({
      ...prev,
      [stepKey]: {
        status: "submitted",
        tries: (prev[stepKey]?.tries ?? 0) + 1,
        measured: candidate.value,
        unit: candidate.unit,
        passed,
        message: msg,
        debugBreakdown: {
          valueCheck,
          orientationCheck,
          locationCheck,
          mprPlanes: mprPlanesCurrent
            ? {
                current: mprPlanesCurrent,
                reference: ref?.mprPlanes,
              }
            : undefined,
        },
      },
    }));

    setTaskStarted(false);
    setShowHint(true);
  };

  const clearMeasurement = () => {
    const renderingEngine = getRenderingEngine(RENDERING_ENGINE_ID);
    let removed = false;

    if (candidate?.annotationUID) {
      annotation.state.removeAnnotation(candidate.annotationUID);
      removed = true;
    } else if (renderingEngine && candidate?.viewportId && candidate?.toolKey) {
      const vp: any = renderingEngine.getViewport(candidate.viewportId);
      const element = vp?.element as HTMLDivElement | undefined;
      if (element) {
        const anns = annotation.state.getAnnotations(candidate.toolKey, element) ?? [];
        const last = anns[anns.length - 1];
        if (last?.annotationUID) {
          annotation.state.removeAnnotation(last.annotationUID);
          removed = true;
        }
      }
    }

    if (removed && renderingEngine) {
      const viewportIds = viewports.map((v) => v.id);
      renderingEngine.renderViewports(viewportIds);
    }

    setCandidate(null);
    setError(null);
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

    const renderingEngine = getRenderingEngine(RENDERING_ENGINE_ID);
    const planeIds = ["CT_AXIAL", "CT_SAGITTAL", "CT_CORONAL"] as const;
    const mprPlanes = renderingEngine
      ? planeIds.map((id) => {
          const vp: any = renderingEngine.getViewport(id);
          const camera = vp?.getCamera?.();
          return {
            viewportId: id,
            origin: camera?.focalPoint ?? null,
            normal: camera?.viewPlaneNormal ?? null,
          };
        })
      : undefined;

    saveReference(MEASURING_TEST, activeCase.caseId, activeTask.taskId, {
      toolKey: candidate.toolKey,
      value: candidate.value,
      unit: candidate.unit,
      pointsWorld: candidate.pointsWorld,
      viewportOrientation: candidate.viewportOrientation ?? "UNKNOWN",
      mprPlanes,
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

  // Dataset sa načíta až po kliknutí na úlohu.

  const refForActive = refs?.[activeCase.caseId]?.[activeTask.taskId];

  return (
    <div
      className={`${card} h-full min-h-0 overflow-hidden`}
      style={{ display: "grid", gridTemplateColumns: "380px 1fr" }}
    >
      <TestingHelpModal
        open={showHelp}
        title="Ako pracovať s Measuring testom"
        subtitle="Krátke pokyny pre úspešné vyhodnotenie merania."
        onClose={() => setShowHelp(false)}
        closeLabel="Zavrieť"
        body={
          <>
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
            <div className="mt-2 flex items-center justify-between">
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
          </>
        }
      />

      <TestingHelpModal
        open={showHint}
        title={stepResult.status === "submitted" ? `Results: ${activeTask.title}` : `Hint: ${activeTask.title}`}
        subtitle={stepResult.status === "submitted" ? "Vyhodnotenie merania" : activeTask.hint}
        onClose={() => setShowHint(false)}
        closeLabel="Zavrieť"
        body={
          stepResult.status === "submitted" ? (
            <>
              <div className="grid gap-2 rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="text-xs font-semibold text-zinc-300">Hodnota</div>
                <div
                  className={
                    stepResult.debugBreakdown?.valueCheck?.ok ? "text-emerald-200" : "text-red-200"
                  }
                >
                  {stepResult.debugBreakdown?.valueCheck?.measured?.toFixed(2)} {stepResult.unit}
                </div>
                {stepResult.debugBreakdown?.valueCheck?.reference !== undefined ? (
                  <div className="text-sm text-zinc-100">
                    Referencia: {stepResult.debugBreakdown.valueCheck.reference.toFixed(2)} {stepResult.unit}
                  </div>
                ) : (
                  <div className="text-sm text-zinc-400">Referencia: n/a</div>
                )}
                {stepResult.debugBreakdown?.valueCheck?.diff !== undefined ? (
                  <div className="text-sm text-zinc-100">
                    Rozdiel: {stepResult.debugBreakdown.valueCheck.diff.toFixed(2)} {stepResult.unit}
                  </div>
                ) : null}
                <div className="text-sm text-zinc-100">
                  Tolerancia: {activeTask.tolerance} {activeTask.unit}
                </div>
              </div>

              {activeTask.requiredOrientation !== "ANY" ? (
                <div className="grid gap-2 rounded-xl border border-white/10 bg-black/20 p-3">
                  <div className="text-xs font-semibold text-zinc-300">Orientácia</div>
                  <div
                    className={
                      stepResult.debugBreakdown?.orientationCheck?.ok ? "text-emerald-200" : "text-red-200"
                    }
                  >
                    {stepResult.debugBreakdown?.orientationCheck?.actual ?? "UNKNOWN"}
                  </div>
                  <div className="text-sm text-zinc-100">
                    Očakávané: {activeTask.requiredOrientation}
                  </div>
                </div>
              ) : null}

              {activeTask.locationToleranceMm ? (
                <div className="grid gap-2 rounded-xl border border-white/10 bg-black/20 p-3">
                  <div className="text-xs font-semibold text-zinc-300">Poloha</div>
                  <div
                    className={
                      stepResult.debugBreakdown?.locationCheck?.ok ? "text-emerald-200" : "text-red-200"
                    }
                  >
                    {stepResult.debugBreakdown?.locationCheck?.ok ? "OK" : "MIMO"}
                  </div>
                  <div className="text-sm text-zinc-100">
                    Tolerancia: {activeTask.locationToleranceMm} mm
                  </div>
                  <div
                    className={
                      stepResult.debugBreakdown?.locationCheck?.ok ? "text-emerald-200" : "text-red-200"
                    }
                  >
                    Candidate: {candidate?.pointsWorld ? candidate.pointsWorld.map((p) => p.map((v) => v.toFixed(2)).join(", ")).join(" | ") : "n/a"}
                  </div>
                  <div
                    className={
                      stepResult.debugBreakdown?.locationCheck?.ok ? "text-emerald-200" : "text-red-200"
                    }
                  >
                    Reference: {refForActive?.pointsWorld ? refForActive.pointsWorld.map((p) => p.map((v) => v.toFixed(2)).join(", ")).join(" | ") : "n/a"}
                  </div>
                </div>
              ) : null}

              {stepResult.debugBreakdown?.mprPlanes?.current ? (
                <div className="grid gap-2 rounded-xl border border-white/10 bg-black/20 p-3">
                  <div className="text-xs font-semibold text-zinc-300">MPR roviny</div>
                  {stepResult.debugBreakdown.mprPlanes.current.map((p) => {
                    const refPlane = stepResult.debugBreakdown?.mprPlanes?.reference?.find(
                      (r) => r.viewportId === p.viewportId
                    );
                    const expectedViewportId =
                      activeTask.requiredOrientation === "AXIAL"
                        ? "CT_AXIAL"
                        : activeTask.requiredOrientation === "SAGITTAL"
                          ? "CT_SAGITTAL"
                          : activeTask.requiredOrientation === "CORONAL"
                            ? "CT_CORONAL"
                            : null;
                    const isExpectedPlane = expectedViewportId === p.viewportId;
                    const originDiff =
                      p.origin && refPlane?.origin
                        ? Math.sqrt(
                            Math.pow(p.origin[0] - refPlane.origin[0], 2) +
                              Math.pow(p.origin[1] - refPlane.origin[1], 2) +
                              Math.pow(p.origin[2] - refPlane.origin[2], 2)
                          )
                        : undefined;
                    const normalDot =
                      p.normal && refPlane?.normal
                        ? p.normal[0] * refPlane.normal[0] +
                          p.normal[1] * refPlane.normal[1] +
                          p.normal[2] * refPlane.normal[2]
                        : undefined;
                    const normalAngleDeg =
                      typeof normalDot === "number"
                        ? (Math.acos(Math.min(1, Math.max(-1, normalDot))) * 180) / Math.PI
                        : undefined;

                    const originOk = originDiff === undefined ? true : originDiff <= 1;
                    const normalOk = normalAngleDeg === undefined ? true : normalAngleDeg <= 1;

                    return (
                      <div key={p.viewportId} className="text-xs text-zinc-200">
                        <div
                          className={
                            "text-[11px] " +
                            (isExpectedPlane ? "text-emerald-200 font-semibold" : "text-zinc-400")
                          }
                        >
                          {p.viewportId}
                        </div>
                        <div className="mt-1 text-[12px]">
                          Origin: {p.origin ? p.origin.map((v) => v.toFixed(2)).join(", ") : "n/a"}
                        </div>
                        <div className="text-[12px]">
                          Normal: {p.normal ? p.normal.map((v) => v.toFixed(3)).join(", ") : "n/a"}
                        </div>
                        {refPlane ? (
                          <div className="mt-1 text-[12px] text-zinc-300">
                            Ref origin: {refPlane.origin ? refPlane.origin.map((v) => v.toFixed(2)).join(", ") : "n/a"}
                          </div>
                        ) : (
                          <div className="mt-1 text-[12px] text-zinc-400">Referencia: n/a</div>
                        )}
                        {originDiff !== undefined ? (
                          <div className={originOk ? "text-emerald-200" : "text-red-200"}>
                            Origin diff: {originDiff.toFixed(2)} mm (tol 1mm)
                          </div>
                        ) : null}
                        {normalAngleDeg !== undefined ? (
                          <div className={normalOk ? "text-emerald-200" : "text-red-200"}>
                            Normal diff: {normalAngleDeg.toFixed(2)}° (tol 1°)
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </>
          ) : (
            <>
              <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="text-xs font-semibold text-zinc-300">Zadanie úlohy</div>
                <div className="mt-1 text-sm text-zinc-100">
                  Zmeraj požadovanú štruktúru v zadanom reze a potvrď výsledok.
                  Postupuj presne podľa cieľovej oblasti a používaj správny nástroj.
                  Presnosť merania ovplyvňuje aj nastavenie rezov (MPR lines).
                </div>
              </div>

              <div className="grid gap-2 rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="text-xs font-semibold text-zinc-300">Požiadavky</div>
                <div className="text-sm text-zinc-100">
                  Rovina merania: {activeTask.requiredOrientation}
                </div>
                <div className="text-sm text-zinc-100">
                  Tolerancia: {activeTask.tolerance} {activeTask.unit}
                </div>
                <div className="text-sm text-zinc-100">
                  Tolerancia MPR lines: 1 mm / 1° (hodnotí sa aj nastavenie MPR rovín)
                </div>
                {activeTask.locationToleranceMm ? (
                  <div className="text-sm text-zinc-100">
                    Tolerancia polohy: {activeTask.locationToleranceMm} mm
                  </div>
                ) : null}
              </div>

              <div className="grid gap-2 rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="text-xs font-semibold text-zinc-300">Hodnotené parametre</div>
                <div className="text-sm text-zinc-100">Typ hodnoty: {activeTask.valueKind}</div>
                <div className="text-sm text-zinc-100">Jednotka: {activeTask.unit}</div>
                {activeTask.locationToleranceMm ? (
                  <div className="text-sm text-zinc-100">Poloha merania (v mm)</div>
                ) : (
                  <div className="text-sm text-zinc-100">Poloha merania sa nevyhodnocuje</div>
                )}
                <div className="text-sm text-zinc-100">Nastavenie MPR lines (roviny a orientácia)</div>
              </div>
            </>
          )
        }
      />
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
                  onClick={() => {
                    setStepIndex(idx);
                    void loadCaseDataset();
                  }}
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

              <button className={btn} onClick={() => setShowHint(true)} disabled={isLoading}>
                Hint
              </button>

              <button className={btn} onClick={clearMeasurement} disabled={!candidate || isLoading}>
                Zmazať meranie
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