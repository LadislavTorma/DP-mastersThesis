import { useEffect, useMemo, useRef, useState } from "react";
import { Enums, getRenderingEngine } from "@cornerstonejs/core";
import { Enums as csToolsEnums } from "@cornerstonejs/tools";
import { eventTarget } from "@cornerstonejs/core";

import DynamicLayout from "../viewer/DCMviewer/DynamicLayout";
import { addFile, extractImagesFromZip, handleFileUpload } from "../viewer/DCMloader/loadFromFileUtils";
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

function resolveAssetUrl(assetPath: string) {
  // Pozor: ak assetPath už začína na '/', tak `/${assetPath}` vytvorí "//...",
  // čo sa v URL resolveri správa ako scheme-relative URL (prepíše host).
  const base = import.meta.env.BASE_URL || "/";
  const baseUrl = new URL(base, window.location.origin);
  const normalized = assetPath.startsWith("/") ? assetPath.slice(1) : assetPath;
  return new URL(normalized, baseUrl).toString();
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchZipBlobWithFallback(
  url: string,
  opts?: { signal?: AbortSignal; retries?: number }
): Promise<{ blob: Blob; status: number; contentType: string; finalUrl: string; via: "fetch" | "xhr" }> {
  const retries = Math.max(0, opts?.retries ?? 1);

  // 1) Try fetch first (with small retry on transient ERR_FAILED / stream errors)
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const attemptUrl =
      attempt === 0
        ? url
        : `${url}${url.includes("?") ? "&" : "?"}_t=${Date.now()}_${attempt}`;

    try {
      const res = await fetch(attemptUrl, { cache: "no-store", signal: opts?.signal });
      const contentType = res.headers.get("content-type") ?? "";
      // NOTE: reading body can still throw even when status=200
      const blob = await res.blob();
      return { blob, status: res.status, contentType, finalUrl: attemptUrl, via: "fetch" };
    } catch (e) {
      lastError = e;
      // if aborted, don't retry
      if (opts?.signal?.aborted) throw e;
      if (attempt < retries) await sleep(250);
    }
  }

  // 2) XHR fallback (can be more reliable on some Windows/Chromium edge cases)
  return await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let lastLoaded = 0;
    let lastTotal = 0;
    let startedAt = 0;

    const onAbort = () => {
      try {
        xhr.abort();
      } catch {
        // ignore
      }
    };

    if (opts?.signal) {
      if (opts.signal.aborted) {
        reject(lastError ?? new DOMException("Aborted", "AbortError"));
        return;
      }
      opts.signal.addEventListener("abort", onAbort, { once: true });
    }

    xhr.open("GET", url, true);
    xhr.responseType = "blob";
    xhr.timeout = 120_000;

    xhr.onloadstart = () => {
      startedAt = performance.now();
    };

    xhr.onprogress = (evt) => {
      if (typeof evt.loaded === "number") lastLoaded = evt.loaded;
      if (typeof evt.total === "number") lastTotal = evt.total;
      // Keep this lightweight; we print summary on error/finish.
    };

    xhr.onload = () => {
      if (opts?.signal) opts.signal.removeEventListener("abort", onAbort);
      const status = xhr.status;
      const contentType = xhr.getResponseHeader("content-type") ?? "";
      const contentLengthHeader = xhr.getResponseHeader("content-length");
      const expectedBytes = contentLengthHeader ? Number(contentLengthHeader) : NaN;
      const blob = xhr.response;
      if (status >= 200 && status < 300 && blob instanceof Blob) {
        // If server reported length, check it matches.
        if (Number.isFinite(expectedBytes) && blob.size > 0 && blob.size !== expectedBytes) {
          reject(
            new Error(
              `XHR downloaded incomplete body (got=${blob.size}B, expected=${expectedBytes}B, progressLoaded=${lastLoaded}B, progressTotal=${lastTotal}B)`
            )
          );
          return;
        }
        resolve({ blob, status, contentType, finalUrl: url, via: "xhr" });
      } else {
        reject(
          new Error(
            `XHR failed (status=${status}, contentType=${contentType || "n/a"}, loaded=${lastLoaded}B, total=${lastTotal}B, ms=${startedAt ? Math.round(performance.now() - startedAt) : "n/a"}). ${lastError instanceof Error ? lastError.message : ""}`
          )
        );
      }
    };

    xhr.onabort = () => {
      if (opts?.signal) opts.signal.removeEventListener("abort", onAbort);
      reject(new DOMException("Aborted", "AbortError"));
    };

    xhr.ontimeout = () => {
      if (opts?.signal) opts.signal.removeEventListener("abort", onAbort);
      reject(
        new Error(
          `XHR timeout while downloading ZIP (loaded=${lastLoaded}B, total=${lastTotal}B, ms=${startedAt ? Math.round(performance.now() - startedAt) : "n/a"})`
        )
      );
    };

    xhr.onerror = () => {
      if (opts?.signal) opts.signal.removeEventListener("abort", onAbort);
      // Note: XHR will also fire error on some aborted/connection-reset scenarios;
      // caller treats AbortError separately.
      reject(
        new Error(
          `XHR network error while downloading ZIP (loaded=${lastLoaded}B, total=${lastTotal}B, ms=${startedAt ? Math.round(performance.now() - startedAt) : "n/a"})`
        )
      );
    };

    xhr.send();
  });
}

async function loadZipViaServerSideEntries(
  zipAssetPath: string,
  opts?: { signal?: AbortSignal }
): Promise<string[]> {
  const zipRel = zipAssetPath.startsWith("/") ? zipAssetPath.slice(1) : zipAssetPath;
  const indexUrl = new URL(`/__zip_index__/${zipRel}`, window.location.origin).toString();

  const indexRes = await fetch(indexUrl, { cache: "no-store", signal: opts?.signal });
  if (!indexRes.ok) {
    throw new Error(`ZIP index failed (HTTP ${indexRes.status})`);
  }

  const names = (await indexRes.json()) as string[];
  if (!Array.isArray(names) || names.length === 0) {
    throw new Error("ZIP index is empty");
  }

  // Fetch entries as individual small blobs and add them as DICOM files.
  // Keep concurrency modest to avoid stressing the dev server.
  const concurrency = 6;
  let nextIndex = 0;
  const allImageIds: string[] = [];

  const worker = async () => {
    while (true) {
      if (opts?.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const i = nextIndex++;
      if (i >= names.length) return;
      const name = names[i];
      const fileUrl = new URL(
        `/__zip_file__/${zipRel}?name=${encodeURIComponent(name)}`,
        window.location.origin
      ).toString();

      const res = await fetch(fileUrl, { cache: "no-store", signal: opts?.signal });
      if (!res.ok) continue;
      const blob = await res.blob();
      const f = new File([blob], name, { type: "" });
      const ids = await addFile(f);
      if (ids?.length) allImageIds.push(...ids);
    }
  };

  const workers = Array.from({ length: concurrency }, () => worker());
  await Promise.all(workers);
  return allImageIds;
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

type HelpMode = "intro" | "hint" | "result";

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
  const [submittedCandidate, setSubmittedCandidate] = useState<MeasurementCandidate | null>(null);

  const [helpOpen, setHelpOpen] = useState(false);
  const [helpMode, setHelpMode] = useState<HelpMode>("intro");

  const toolGroupsCreatedRef = useRef(false);
  const pendingAutoLoadStepRef = useRef<number | null>(null);
  const loadAbortRef = useRef<AbortController | null>(null);
  const author = useMemo(() => isAuthorMode(), []);

  useEffect(() => {
    // Show intro once per session.
    try {
      const key = "measuring:introSeen";
      const seen = sessionStorage.getItem(key);
      if (!seen) {
        sessionStorage.setItem(key, "1");
        setHelpMode("intro");
        setHelpOpen(true);
      }
    } catch {
      // ignore
    }
  }, []);

  const viewports = useMemo(() => {
    return mpr3dPrimaryLayout.map((vp) => {
      if (vp.viewportType === Enums.ViewportType.VOLUME_3D) return vp;
      return { ...vp, toolGroup: MEASURING_VOLUME_TOOLGROUP.toolGroupId };
    });
  }, []);

  useEffect(() => {
    setRefs(loadReferences(MEASURING_TEST));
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
      // Abort any in-flight download to avoid overlapping large ZIP transfers.
      loadAbortRef.current?.abort();
      const controller = new AbortController();
      loadAbortRef.current = controller;

      const url = resolveAssetUrl(activeCase.assetPath);
      console.groupCollapsed("[Measuring] loadCaseDataset");
      console.log("assetPath", activeCase.assetPath);
      console.log("resolvedUrl", url);

      let ids: string[] = [];

      try {
        const { blob, status, contentType, finalUrl, via } = await fetchZipBlobWithFallback(url, {
          signal: controller.signal,
          retries: 2,
        });

        console.log("downloadVia", via);
        console.log("finalUrl", finalUrl);
        console.log("httpStatus", status);
        console.log("contentType", contentType);
        console.log("blobSizeBytes", blob.size);

        if (status < 200 || status >= 300) {
          throw new Error(
            `Dataset sa nenašiel (${status}). Skontroluj, či existuje ${activeCase.assetPath} v public priečinku.`
          );
        }

        if (contentType.includes("text/html")) {
          throw new Error(
            `Server vrátil HTML namiesto ZIPu (${finalUrl}). Skontroluj, či súbor existuje v public a či sa správne servuje.`
          );
        }

        const file = new File([blob], `${activeCase.caseId}.zip`, { type: "application/zip" });

        // Rýchla diagnostika: koľko súborov je v ZIPe.
        try {
          const extracted = await extractImagesFromZip(file);
          console.log("zipExtractedFiles", extracted.length);
        } catch (zipErr) {
          console.warn("zipExtractFailed", zipErr);
        }

        ids = await handleFileUpload(file);
      } catch (zipDlErr) {
        console.warn("zipDownloadFailed_switchingToServerSideEntries", zipDlErr);
        // Dev-server fallback: serve individual ZIP entries as small files.
        ids = await loadZipViaServerSideEntries(activeCase.assetPath, { signal: controller.signal });
      }

      console.log("imageIds", ids?.length ?? 0);
      console.groupEnd();
      if (!ids?.length) throw new Error("Dataset je prázdny alebo sa nedal spracovať.");

      const index = buildSeriesIndex(ids);
      setSeriesList(index);

      const best = pickDefaultSeries(index);
      setSelectedSeries(best);

      if (best) setImageIds(sortSeriesImageIds(best));
      else setImageIds(ids);

      setTaskStarted(false);
      setCandidate(null);
      setSubmittedCandidate(null);
    } catch (e: any) {
      // If user clicked another step mid-download, ignore abort errors.
      if (e?.name === "AbortError") return;
      try {
        console.groupEnd();
      } catch {
        // ignore
      }
      setError(e?.message ?? "Chyba pri načítaní datasetu.");
    } finally {
      setIsLoading(false);
      loadAbortRef.current = null;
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
      setSubmittedCandidate(null);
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
    setSubmittedCandidate(null);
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

    if (!ref && !author) {
      setError("Chýba referencia. Otvor stránku s ?author=1 a ulož referenciu, alebo importuj JSON.");
      return;
    }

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

    setSubmittedCandidate({
      ...candidate,
      pointsWorld: candidate.pointsWorld ? candidate.pointsWorld.map((p) => [...p]) : undefined,
    });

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
      viewportId: candidate.viewportId ?? "UNKNOWN",
    });

    setRefs(loadReferences(MEASURING_TEST));
    setError(null);
  };

  const goNext = () => {
    const next = Math.min(stepIndex + 1, MEASURING_TEST.cases.length - 1);
    pendingAutoLoadStepRef.current = next;
    setStepIndex(next);
  };

  const goPrev = () => {
    const prev = Math.max(stepIndex - 1, 0);
    pendingAutoLoadStepRef.current = prev;
    setStepIndex(prev);
  };

  useEffect(() => {
    setImageIds([]);
    setSeriesList([]);
    setSelectedSeries(null);
    setPickedFilesCount(0);
    setError(null);
    setCandidate(null);
    setSubmittedCandidate(null);
    setTaskStarted(false);
    toolGroupsCreatedRef.current = false;

    // Ak užívateľ zmenil step (alebo klikol next/prev), automaticky načítaj dataset.
    if (pendingAutoLoadStepRef.current === stepIndex) {
      pendingAutoLoadStepRef.current = null;
      void loadCaseDataset();
    }
  }, [stepIndex]);

  const refForActive = refs?.[activeCase.caseId]?.[activeTask.taskId];

  const openHelp = (mode: HelpMode) => {
    setHelpMode(mode);
    setHelpOpen(true);
  };

  const closeHelp = () => setHelpOpen(false);

  const resultCandidate = submittedCandidate ?? candidate;
  const expectedOrientation = activeTask.requiredOrientation;
  const actualOrientation =
    resultCandidate?.viewportOrientation ?? normalizeViewportOrientationFromId(resultCandidate?.viewportId);
  const orientationOk = expectedOrientation === "ANY" || actualOrientation === expectedOrientation;

  const referenceValue = refForActive?.value;
  const measuredValue =
    stepResult.status === "submitted" && typeof stepResult.measured === "number"
      ? stepResult.measured
      : typeof resultCandidate?.value === "number"
        ? resultCandidate.value
        : undefined;
  const valueDiff =
    typeof measuredValue === "number" && typeof referenceValue === "number"
      ? Math.abs(measuredValue - referenceValue)
      : undefined;

  const locationOk =
    !!(
      activeTask.locationToleranceMm &&
      refForActive?.pointsWorld &&
      resultCandidate?.pointsWorld &&
      pointsMatchWithinTolerance(resultCandidate.pointsWorld, refForActive.pointsWorld, activeTask.locationToleranceMm)
    );

  const hasLocationCheck = !!(
    activeTask.locationToleranceMm &&
    refForActive?.pointsWorld &&
    resultCandidate?.pointsWorld
  );

  const helpTitle =
    helpMode === "intro"
      ? "Ako pracovať s Measuring testom"
      : helpMode === "hint"
        ? `Hint — ${activeCase.title}`
        : `Result — ${activeCase.title}`;

  const helpSubtitle =
    helpMode === "intro"
      ? "Education → Testing → Measuring"
      : `${activeTask.title}`;

  const helpSection = "rounded-xl border border-white/10 bg-black/20 p-3";

  const helpBody =
    helpMode === "intro" ? (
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
    ) : helpMode === "hint" ? (
      <>
        <div className={helpSection + " grid gap-2"}>
          <div className="font-semibold text-zinc-100">Zadanie</div>
          <div>{activeTask.hint}</div>
        </div>

        <div className={helpSection + " grid gap-2"}>
          <div className="font-semibold text-zinc-100">Odporúčanie</div>
          {refForActive?.viewportId ? (
            <div>Meraj vo viewporte: {refForActive.viewportId}</div>
          ) : (
            <div>Rovina merania: {activeTask.requiredOrientation}</div>
          )}
          <div>Tool: {activeTask.toolKey}</div>
        </div>

        <div className={helpSection + " grid gap-2"}>
          <div className="font-semibold text-zinc-100">Hodnotenie</div>
          <div>Hodnota: porovnáva sa s referenciou (tolerancia {activeTask.tolerance} {activeTask.unit}).</div>
          {activeTask.locationToleranceMm ? (
            <div>Poloha: kontroluje sa, či je meranie na správnom mieste (±{activeTask.locationToleranceMm} mm).</div>
          ) : null}
          <div>MPR: kontroluje sa rovina merania podľa viewportu/orientácie.</div>
        </div>
      </>
    ) : (
      <>
        {refForActive ? null : (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
            Chýba referenčné meranie.
          </div>
        )}

        <div className={helpSection + " grid gap-2"}>
          <div className="font-semibold text-zinc-100">Stav</div>
          <div>
            {stepResult.status === "submitted" ? (
              <span className={stepResult.passed ? "text-emerald-200" : "text-red-200"}>
                {stepResult.passed ? "OK" : "FAIL"}
              </span>
            ) : (
              <span className="text-zinc-300">Neodovzdané</span>
            )}
            {stepResult.message ? <span className="ml-2 text-zinc-300">{stepResult.message}</span> : null}
          </div>
        </div>

        <div className={helpSection + " grid gap-2"}>
          <div className="font-semibold text-zinc-100">Hodnota</div>
          <div>Measured: {typeof measuredValue === "number" ? `${measuredValue.toFixed(2)} ${activeTask.unit}` : "n/a"}</div>
          <div>Reference: {typeof referenceValue === "number" ? `${referenceValue.toFixed(2)} ${activeTask.unit}` : "n/a"}</div>
          <div>Diff: {typeof valueDiff === "number" ? `${valueDiff.toFixed(2)} ${activeTask.unit}` : "n/a"}</div>
          <div>Tolerancia: {activeTask.tolerance} {activeTask.unit}</div>
        </div>

        <div className={helpSection + " grid gap-2"}>
          <div className="font-semibold text-zinc-100">Rovina / viewport</div>
          <div>
            Expected: {expectedOrientation} | Actual: {actualOrientation ?? "UNKNOWN"} |{" "}
            <span className={orientationOk ? "text-emerald-200" : "text-red-200"}>
              {orientationOk ? "OK" : "FAIL"}
            </span>
          </div>
          {refForActive?.viewportId ? <div>Referencia viewportId: {refForActive.viewportId}</div> : null}
        </div>

        <div className={helpSection + " grid gap-2"}>
          <div className="font-semibold text-zinc-100">Poloha</div>
          {hasLocationCheck ? (
            <div className={locationOk ? "text-emerald-200" : "text-red-200"}>
              {locationOk ? "OK" : "FAIL"} (tolerancia ±{activeTask.locationToleranceMm} mm)
            </div>
          ) : (
            <div className="text-zinc-300">Bez kontroly polohy.</div>
          )}
        </div>

        <div className={helpSection + " grid gap-2"}>
          <div className="font-semibold text-zinc-100">MPR viewports</div>
          <div className={expectedOrientation === "AXIAL" ? "text-emerald-200" : "text-zinc-300"}>CT_AXIAL</div>
          <div className={expectedOrientation === "SAGITTAL" ? "text-emerald-200" : "text-zinc-300"}>CT_SAGITTAL</div>
          <div className={expectedOrientation === "CORONAL" ? "text-emerald-200" : "text-zinc-300"}>CT_CORONAL</div>
        </div>
      </>
    );

  return (
    <>
      <TestingHelpModal
        open={helpOpen}
        title={helpTitle}
        subtitle={helpSubtitle}
        body={helpBody}
        onClose={closeHelp}
        closeLabel={helpMode === "intro" ? "Rozumiem" : helpMode === "hint" ? "Zavrieť" : "Zavrieť"}
      />

      <div
        className={`${card} h-full min-h-0 overflow-hidden`}
        style={{ display: "grid", gridTemplateColumns: "380px 1fr" }}
      >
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
                  disabled={isLoading}
                  onClick={() => {
                    if (isLoading) return;
                    // Klik na aktuálny step = reload datasetu (užitočné pri debugovaní / keď fetch zlyhá).
                    if (idx === stepIndex) {
                      void loadCaseDataset();
                      return;
                    }
                    pendingAutoLoadStepRef.current = idx;
                    setStepIndex(idx);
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
            <div className="flex items-start justify-between gap-3">
              <div className="text-sm font-semibold text-zinc-100">
                {activeCase.title}. {activeTask.title}
              </div>
              <button
                className={btn}
                type="button"
                disabled={isLoading}
                onClick={() => openHelp(stepResult.status === "submitted" ? "result" : "hint")}
              >
                {stepResult.status === "submitted" ? "Result" : "Hint"}
              </button>
            </div>
            <div className="text-xs text-zinc-400">{activeTask.hint}</div>

            <div className="mt-2 grid gap-2">
              <button className={btn} onClick={loadCaseDataset} disabled={isLoading}>
                Načítať dataset (ZIP)
              </button>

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
                      ({refForActive.toolKey}, {refForActive.viewportOrientation ?? "UNKNOWN"}, {refForActive.viewportId ?? "UNKNOWN"})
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
    </>
  );
}
