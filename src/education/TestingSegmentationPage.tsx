import { useEffect, useMemo, useRef, useState } from "react";
import DynamicLayout from "../viewer/DCMviewer/DynamicLayout";
import { handleFileUpload } from "../viewer/DCMloader/loadFromFileUtils";
import { activateTool, createToolGroup } from "../viewer/DCMviewer/ToolService";
import { defaultToolGroups } from "../viewer/DCMviewer/DefaultToolGroups";
import { mpr3dPrimaryLayout } from "../viewer/DCMviewer/mpr3dPrimaryLayout";
import SegmentationToolbar from "./SegmentationToolbar";
import { getRenderingEngine, volumeLoader } from "@cornerstonejs/core";
import { segmentation, Enums as csToolsEnums } from "@cornerstonejs/tools";
import {
  buildSeriesIndex,
  pickDefaultSeries,
  sortSeriesImageIds,
  type SeriesRecord,
} from "../viewer/study/studyManager";

// IDs pre Cornerstone: musia byť konzistentné naprieč viewer kódom.
const RENDERING_ENGINE_ID = "myRenderingEngine";

// Volume ID používame pre MPR/3D (stack layout ide bez volume).
const VOLUME_ID = "cornerstoneStreamingImageVolume:myVolume";

type SegmentationStep = {
  key: string;
  title: string;
  assetPath: string;
};

const STEPS: SegmentationStep[] = [
  {
    key: "step-1",
    title: "Step 1",
    assetPath: "education/segmentation/step1.zip",
  },
  {
    key: "step-2",
    title: "Step 2",
    assetPath: "education/segmentation/step2.zip",
  },
  {
    key: "step-3",
    title: "Step 3",
    assetPath: "education/segmentation/step3.zip",
  },
];

// UI „tokeny“ – aby sme nemali tie isté Tailwind classy rozhádzané po JSX.
const card =
  "rounded-2xl border border-white/10 bg-white/[0.04] shadow-lg shadow-black/30";
const btn =
  "inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-zinc-100 hover:bg-white/[0.08] active:bg-white/[0.10] transition disabled:opacity-40 disabled:pointer-events-none";
const field =
  "rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-zinc-100 outline-none focus:ring-2 focus:ring-white/10";

// DUPLIKÁT ViewerPage – budeme to ďalej upravovať špecificky pre Segmentation.
export default function TestingSegmentationPage() {
  const [stepIndex, setStepIndex] = useState<number>(0);
  const step = STEPS[stepIndex];

  // Cornerstone imageIds – kľúčový vstup pre renderovanie (stack aj volume).
  const [imageIds, setImageIds] = useState<string[]>([]);

  // Nájde sa viac sérií (SeriesInstanceUID) → použijeme select na prepínanie.
  const [seriesList, setSeriesList] = useState<SeriesRecord[]>([]);

  // Aktuálne vybraná séria (ovplyvní imageIds, dostupnosť MPR/3D, a default layout).
  const [selectedSeries, setSelectedSeries] = useState<SeriesRecord | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Guard, aby sa tool groupy inicializovali iba raz po nahratí datasetu.
  const toolGroupsCreatedRef = useRef(false);

  // Aktívna segmentation pre túto stránku – aby sme vedeli spraviť cleanup pri zmene step/série.
  const activeSegmentationIdRef = useRef<string | null>(null);

  const canMpr = selectedSeries?.seriesKind === "VOLUME_CANDIDATE";

  const viewports = useMemo(() => {
    return mpr3dPrimaryLayout;
  }, []);

  const volumeIdToUse = VOLUME_ID;

  const toolbarToolGroupId = useMemo(() => {
    return defaultToolGroups.volumeToolGroup.toolGroupId;
  }, []);

  // Tool groupy (Cornerstone Tools) vytvoríme až keď máme imageIds.
  // Tieto tool groupy potom používajú jednotlivé viewporty podľa toolGroupId v layoute.
  useEffect(() => {
    if (!imageIds.length) return;
    if (toolGroupsCreatedRef.current) return;

    createToolGroup(defaultToolGroups.volumeToolGroup, VOLUME_ID);
    createToolGroup(defaultToolGroups.volume3dToolGroup, VOLUME_ID);
    createToolGroup(defaultToolGroups.stackToolGroup, VOLUME_ID);

    toolGroupsCreatedRef.current = true;
  }, [imageIds]);

  // Po načítaní datasetu defaultne aktivuj Brush (ak bude pridaný do toolbaru neskôr).
  useEffect(() => {
    if (!imageIds.length) return;
    if (!canMpr) return;

    // Brush tool instance key v toolgroup-e.
    activateTool(toolbarToolGroupId, "SphereBrush");
  }, [canMpr, imageIds, toolbarToolGroupId]);

  // Segmentation init (labelmap) patrí iba sem – nie do generického Viewport.
  // - vytvorí derived labelmap volume pre aktuálny dataset
  // - zaregistruje segmentation do state
  // - pridá reprezentáciu do všetkých viewportov v tomto layoute
  // - pri zmene step/série uprace staré reprezentácie
  useEffect(() => {
    if (!imageIds.length) return;
    if (!canMpr) return;

    let cancelled = false;

    const sanitize = (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, "_");

    const nextSegmentationId = sanitize(
      `seg_${step?.key ?? "step"}_${selectedSeries?.seriesInstanceUid ?? "series"}`
    );

    const viewportIds = viewports.map((v) => v.id);

    const cleanupPrev = () => {
      const prevId = activeSegmentationIdRef.current;
      if (!prevId || prevId === nextSegmentationId) return;

      for (const vpId of viewportIds) {
        try {
          segmentation.removeSegmentationRepresentations(vpId, { segmentationId: prevId }, true);
        } catch {
          // ignore
        }
      }

      try {
        segmentation.removeSegmentation(prevId);
      } catch {
        // ignore
      }

      activeSegmentationIdRef.current = null;
    };

    const init = async () => {
      cleanupPrev();
      if (cancelled) return;

      // Zaruč, že základný volume existuje (pre derived labelmap).
      try {
        const baseVolume = await volumeLoader.createAndCacheVolume(VOLUME_ID, { imageIds });
        await baseVolume.load();
      } catch {
        // Ak sa volume nedá vytvoriť, segmentation init nemá zmysel.
        return;
      }

      if (cancelled) return;

      // Derived labelmap volume.
      try {
        const maybePromise = volumeLoader.createAndCacheDerivedLabelmapVolume(VOLUME_ID, {
          volumeId: nextSegmentationId,
        });
        await Promise.resolve(maybePromise as any);
      } catch {
        // Ak už existuje v cache, pokračujeme ďalej.
      }

      if (cancelled) return;

      // Register segmentation (active).
      const existing = segmentation.state.getSegmentation(nextSegmentationId);
      if (!existing) {
        segmentation.addSegmentations(
          [
            {
              segmentationId: nextSegmentationId,
              representation: {
                type: csToolsEnums.SegmentationRepresentations.Labelmap,
                data: { volumeId: nextSegmentationId },
              },
            },
          ],
          true
        );
      }

      // Počkaj, kým sú viewporty reálne enabled v rendering engine.
      for (let attempt = 0; attempt < 15; attempt++) {
        if (cancelled) return;

        const renderingEngine = getRenderingEngine(RENDERING_ENGINE_ID);
        const allReady =
          !!renderingEngine && viewportIds.every((vpId) => !!renderingEngine.getViewport(vpId));

        if (!allReady) {
          await new Promise((r) => setTimeout(r, 100));
          continue;
        }

        // Uprac stare reprezentácie na viewportoch (aby sa nevrstvili pri Step1/2/3).
        for (const vpId of viewportIds) {
          try {
            segmentation.removeSegmentationRepresentations(vpId, {}, true);
          } catch {
            // ignore
          }
        }

        // Add labelmap representation to each viewport.
        for (const vpId of viewportIds) {
          try {
            const reps = segmentation.state.getSegmentationRepresentations(vpId, {
              segmentationId: nextSegmentationId,
            });
            if (!reps || reps.length === 0) {
              segmentation.addLabelmapRepresentationToViewport(vpId, [
                { segmentationId: nextSegmentationId },
              ]);
            }
          } catch {
            // ignore
          }
        }

        activeSegmentationIdRef.current = nextSegmentationId;
        return;
      }
    };

    void init();

    return () => {
      cancelled = true;
    };
  }, [canMpr, imageIds, selectedSeries?.seriesInstanceUid, step?.key, viewports]);

  // Po výbere súborov:
  // - premeníme súbory → imageIds (handleFileUpload)
  // - z imageIds vyrobíme index sérií
  // - zvolíme „najlepšiu“ sériu a nastavíme layout
  const resolveAssetUrl = (assetPath: string) => {
    const base = import.meta.env.BASE_URL || "/";
    const baseUrl = new URL(base, window.location.origin);
    return new URL(assetPath, baseUrl).toString();
  };

  const loadStepDataset = async (assetPath: string) => {
    setIsLoading(true);
    setLoadError(null);

    try {
      const url = resolveAssetUrl(assetPath);
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`Nepodarilo sa načítať ${url} (HTTP ${res.status})`);
      }

      const contentType = res.headers.get("content-type") ?? "";
      if (contentType.includes("text/html")) {
        throw new Error(
          `Server vrátil HTML namiesto ZIPu (${url}). Skontroluj, či súbor existuje v public a či sa správne servuje.`
        );
      }

      const blob = await res.blob();
      const file = new File([blob], assetPath.split("/").pop() ?? "dataset.zip", {
        type: blob.type || "application/zip",
      });

      const all = await handleFileUpload(file);

      const index = buildSeriesIndex(all);
      setSeriesList(index);

      const best = pickDefaultSeries(index);
      setSelectedSeries(best);

      if (best) {
        setImageIds(sortSeriesImageIds(best));
      } else {
        setImageIds(all);
      }

      toolGroupsCreatedRef.current = false;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setLoadError(msg);
      setSeriesList([]);
      setSelectedSeries(null);
      setImageIds([]);
      toolGroupsCreatedRef.current = false;
    } finally {
      setIsLoading(false);
    }
  };

  // Prepnutie série v selecte.
  const onSelectSeries = (seriesInstanceUid: string) => {
    const s = seriesList.find((x) => x.seriesInstanceUid === seriesInstanceUid) ?? null;
    setSelectedSeries(s);

    if (s) {
      setImageIds(sortSeriesImageIds(s));
    } else {
      setImageIds([]);
    }

    // Séria sa zmenila → reset tool groups (layout/viewporty môžu byť iné).
    toolGroupsCreatedRef.current = false;
  };

  useEffect(() => {
    if (!step) return;
    void loadStepDataset(step.assetPath);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step?.assetPath]);

  return (
    <div className="h-full min-h-0 flex flex-col gap-3">
      {/* Horný panel: stepper + výber série */}
      <div className={card + " p-3 flex flex-wrap items-center gap-3"}>
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-zinc-100">Segmentation</span>
          <span className="text-xs opacity-70">{step?.title}</span>
          {isLoading && <span className="text-xs opacity-70">Načítavam…</span>}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            className={btn}
            disabled={stepIndex <= 0 || isLoading}
            onClick={() => setStepIndex((v) => Math.max(0, v - 1))}
          >
            Prev
          </button>
          <button
            type="button"
            className={btn}
            disabled={stepIndex >= STEPS.length - 1 || isLoading}
            onClick={() => setStepIndex((v) => Math.min(STEPS.length - 1, v + 1))}
          >
            Next
          </button>
        </div>

        {/* Select sa zobrazí až keď vieme, že existujú série */}
        {seriesList.length > 0 && (
          <select
            value={selectedSeries?.seriesInstanceUid ?? ""}
            onChange={(e) => onSelectSeries(e.target.value)}
            className={field}
          >
            {seriesList.map((s) => (
              <option key={s.seriesInstanceUid} value={s.seriesInstanceUid}>
                {(s.modality ?? "NA").toUpperCase()} | {s.instances.length} | {s.seriesKind}
              </option>
            ))}
          </select>
        )}

        <div className="ml-auto text-xs opacity-70">
          {step ? resolveAssetUrl(step.assetPath) : ""}
        </div>
      </div>

      {/* Edukačný hint, keď je séria nevhodná pre MPR/3D */}
      {!canMpr && selectedSeries && (
        <div className="px-1 text-xs opacity-80">
          Táto séria nie je vhodná na volume render. MPR a 3D sa zapína pre CT alebo MR s
          viacerými slice a validnými IOP/IPP tagmi.
        </div>
      )}

      {loadError && (
        <div className={card + " p-3 text-xs opacity-80"}>
          <div className="font-semibold text-zinc-100">Dataset sa nenačítal</div>
          <div className="mt-1 opacity-80">{loadError}</div>
          <div className="mt-2 opacity-70">
            Očakávam súbory v <span className="font-mono">public/education/segmentation</span>:
            <span className="font-mono"> step1.zip</span>, <span className="font-mono">step2.zip</span>,
            <span className="font-mono"> step3.zip</span>
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 flex gap-3">
        <div className="flex-1 min-h-0">
          {imageIds.length ? (
            /* Samotný viewer (layout viewportov + Cornerstone rendering) */
            <DynamicLayout
              viewports={viewports}
              renderingEngineId={RENDERING_ENGINE_ID}
              imageIds={imageIds}
              volumeId={volumeIdToUse}
              showCineButtons={selectedSeries?.showCine}
            />
          ) : (
            /* Empty state – kým používateľ nenahrá dáta */
            <div className={card + " p-6 text-sm opacity-80"}>Vyber DICOM súbory.</div>
          )}
        </div>

        {imageIds.length > 0 && (
          <div className={card + " shrink-0 p-2 flex flex-col"}>
            <SegmentationToolbar toolGroupId={toolbarToolGroupId} />
          </div>
        )}
      </div>
    </div>
  );
}
