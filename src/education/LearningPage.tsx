import { useEffect, useMemo, useRef, useState } from "react";
import DynamicLayout from "../viewer/DCMviewer/DynamicLayout";
import { handleFileUpload } from "../viewer/DCMloader/loadFromFileUtils";
import { createToolGroup } from "../viewer/DCMviewer/ToolService";
import { defaultToolGroups } from "../viewer/DCMviewer/DefaultToolGroups";
import { mpr3dPrimaryLayout } from "../viewer/DCMviewer/mpr3dPrimaryLayout";
import { getRenderingEngine, volumeLoader } from "@cornerstonejs/core";
import { segmentation, Enums as csToolsEnums } from "@cornerstonejs/tools";
import type { ViewportConfig } from "../viewer/DCMviewer/ViewportLayoutTypes";
import {
  buildSeriesIndex,
  pickDefaultSeries,
  sortSeriesImageIds,
  type SeriesRecord,
} from "../viewer/study/studyManager";
import { TOTALSEG_LABEL_OPTIONS, TOTALSEG_LABELS } from "./totalsegLabels";

// IDs pre Cornerstone: musia byť konzistentné naprieč viewer kódom.
const RENDERING_ENGINE_ID = "myRenderingEngine";

// Základný CT volume.
const VOLUME_ID = "cornerstoneStreamingImageVolume:learningVolume";

// Plná Totalseg segmentation ako volume načítaná z NIfTI.
const SEG_FULL_VOLUME_ID = "nifti:totalsegFull";

// Derived labelmap volume, ktorý renderujeme ako overlay (typicky iba vybraný organ).
const SEG_SELECTED_LABELMAP_VOLUME_ID = "totalsegSelectedLabelmap";

// Segmentation ID v Cornerstone Tools state.
const SEGMENTATION_ID = "totalsegSelected";

// UI tokeny
const card =
  "rounded-2xl border border-white/10 bg-white/[0.04] shadow-lg shadow-black/30";
const btn =
  "inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-zinc-100 hover:bg-white/[0.08] active:bg-white/[0.10] transition disabled:opacity-40 disabled:pointer-events-none";
const field =
  "w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-zinc-100 outline-none focus:ring-2 focus:ring-white/10";

type LabelPickMode = "single" | "all";

function getScalarData(volume: any): any | null {
  try {
    const d = volume?.getScalarData?.();
    if (d) return d;
  } catch {
  }

  try {
    if (volume?.scalarData) return volume.scalarData;
  } catch {
  }

  try {
    const scalars =
      volume?.imageData?.getPointData?.()?.getScalars?.()?.getData?.();
    if (scalars) return scalars;
  } catch {
  }

  return null;
}

function getDimensions(volume: any): [number, number, number] | null {
  try {
    const dims = volume?.dimensions;
    if (Array.isArray(dims) && dims.length >= 3) return [dims[0], dims[1], dims[2]];
  } catch {
  }

  try {
    const d = volume?.imageData?.getDimensions?.();
    if (Array.isArray(d) && d.length >= 3) return [d[0], d[1], d[2]];
  } catch {
  }

  return null;
}

function clampInt(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Math.trunc(v)));
}

function resolveAssetUrl(path: string) {
  return new URL(`/${path}`, window.location.origin).toString();
}

// Learning tool group: nechávame ľavé tlačidlo voľné (kvôli klikaniu na organ).
const LEARNING_VOLUME_TOOLGROUP = {
  toolGroupId: "LEARNING_VOLUME_TOOLGROUP",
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
      key: "MprLinesTool",
      tooltype: "active",
      options: {
        bindings: [
          {
            mouseButton: csToolsEnums.MouseBindings.Primary,
            modifierKey: csToolsEnums.KeyboardBindings.Shift,
          },
        ],
      },
    },
  ],
} as const;

export default function EducationLearningPage() {
  const [imageIds, setImageIds] = useState<string[]>([]);
  const [seriesList, setSeriesList] = useState<SeriesRecord[]>([]);
  const [selectedSeries, setSelectedSeries] = useState<SeriesRecord | null>(null);

  const [segImageIds, setSegImageIds] = useState<string[]>([]);

  const [isLoadingCt, setIsLoadingCt] = useState(false);
  const [isLoadingSeg, setIsLoadingSeg] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [pickMode, setPickMode] = useState<LabelPickMode>("single");
  const [query, setQuery] = useState("");
  const [selectedLabel, setSelectedLabel] = useState<number | null>(null);

  const activeSegmentationIdRef = useRef<string | null>(null);
  const toolGroupsCreatedRef = useRef(false);

  // Cache volume objekty, nech to zbytočne nenačítava na každý klik.
  const fullSegVolumeRef = useRef<any>(null);
  const derivedLabelmapVolumeRef = useRef<any>(null);

  const [activeViewportId, setActiveViewportId] = useState<string | null>(null);
  const activeViewportElRef = useRef<HTMLDivElement | null>(null);

  const canMpr = selectedSeries?.seriesKind === "VOLUME_CANDIDATE";

  const viewports: ViewportConfig[] = useMemo(() => {
    // Pre orthographic MPR použijeme vlastný toolgroup.
    return mpr3dPrimaryLayout.map((vp) => {
      if (vp.viewportType === "VOLUME_3D") return vp;
      return { ...vp, toolGroup: LEARNING_VOLUME_TOOLGROUP.toolGroupId };
    });
  }, []);

  const filteredLabelOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return TOTALSEG_LABEL_OPTIONS;
    return TOTALSEG_LABEL_OPTIONS.filter((o) =>
      `${o.id} ${o.name}`.toLowerCase().includes(q)
    );
  }, [query]);

  // Tool groupy (Cornerstone Tools) vytvoríme až keď máme CT imageIds.
  useEffect(() => {
    if (!imageIds.length) return;
    if (toolGroupsCreatedRef.current) return;

    createToolGroup(LEARNING_VOLUME_TOOLGROUP as any, VOLUME_ID);
    createToolGroup(defaultToolGroups.volume3dToolGroup, VOLUME_ID);
    createToolGroup(defaultToolGroups.stackToolGroup, VOLUME_ID);

    toolGroupsCreatedRef.current = true;
  }, [imageIds]);

  const onViewportActivated = (viewportId: string, element: HTMLDivElement) => {
    setActiveViewportId(viewportId);
    activeViewportElRef.current = element;
  };

  const loadDemoCt = async () => {
    setError(null);
    setIsLoadingCt(true);
    try {
      const url = resolveAssetUrl("education/learning/ct.zip");
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Nepodarilo sa načítať CT demo (${res.status}).`);
      const blob = await res.blob();
      const file = new File([blob], "ct.zip", { type: "application/zip" });

      const ids = await handleFileUpload(file);
      if (!ids?.length) throw new Error("CT demo je prázdne alebo sa nedalo spracovať.");

      const list = buildSeriesIndex(ids);
      setSeriesList(list);

      const picked = pickDefaultSeries(list);
      if (!picked) throw new Error("Nenašla sa vhodná CT séria v deme.");

      setSelectedSeries(picked);
      setImageIds(sortSeriesImageIds(picked));
    } catch (e: any) {
      setError(e?.message ?? "Chyba pri načítaní CT demo.");
    } finally {
      setIsLoadingCt(false);
    }
  };

  const loadDemoSeg = async () => {
    setError(null);
    setIsLoadingSeg(true);
    try {
      const url = resolveAssetUrl("education/learning/totalseg.nii.gz");
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Nepodarilo sa načítať TotalSegmentator demo (${res.status}).`);
      const blob = await res.blob();
      const file = new File([blob], "totalseg.nii.gz", { type: "application/gzip" });

      const ids = await handleFileUpload(file);
      if (!ids?.length) throw new Error("Segmentation demo je prázdne alebo sa nedalo spracovať.");
      setSegImageIds(ids);
    } catch (e: any) {
      setError(e?.message ?? "Chyba pri načítaní segmentation demo.");
    } finally {
      setIsLoadingSeg(false);
    }
  };

  const onCtUpload = async (file: File) => {
    setError(null);
    setIsLoadingCt(true);
    try {
      const ids = await handleFileUpload(file);
      if (!ids?.length) throw new Error("CT súbor je prázdny alebo sa nedal spracovať.");

      const list = buildSeriesIndex(ids);
      setSeriesList(list);

      const picked = pickDefaultSeries(list);
      if (!picked) throw new Error("Nenašla sa vhodná séria.");

      setSelectedSeries(picked);
      setImageIds(sortSeriesImageIds(picked));
    } catch (e: any) {
      setError(e?.message ?? "Chyba pri nahratí CT.");
    } finally {
      setIsLoadingCt(false);
    }
  };

  const onSegUpload = async (file: File) => {
    setError(null);
    setIsLoadingSeg(true);
    try {
      const ids = await handleFileUpload(file);
      if (!ids?.length) throw new Error("Segmentation súbor je prázdny alebo sa nedal spracovať.");
      setSegImageIds(ids);
    } catch (e: any) {
      setError(e?.message ?? "Chyba pri nahratí segmentation.");
    } finally {
      setIsLoadingSeg(false);
    }
  };

  // Keď zmeníš sériu, uprac state a segmentation.
  useEffect(() => {
    setSelectedLabel(null);
    setSegImageIds([]);
  }, [selectedSeries?.seriesInstanceUid]);

  // Initializácia Totalseg overlay.
  useEffect(() => {
    if (!imageIds.length) return;
    if (!segImageIds.length) return;
    if (!canMpr) return;

    let cancelled = false;

    const viewportIds = viewports.map((v) => v.id);

    const cleanupPrev = () => {
      const prevId = activeSegmentationIdRef.current;
      if (!prevId) return;

      for (const vpId of viewportIds) {
        try {
          segmentation.removeSegmentationRepresentations(
            vpId,
            { segmentationId: prevId },
            true
          );
        } catch {
        }
      }

      try {
        segmentation.removeSegmentation(prevId);
      } catch {
      }

      activeSegmentationIdRef.current = null;
      fullSegVolumeRef.current = null;
      derivedLabelmapVolumeRef.current = null;
    };

    const init = async () => {
      cleanupPrev();
      if (cancelled) return;

      // Base CT volume.
      const baseVolume = await volumeLoader.createAndCacheVolume(VOLUME_ID, { imageIds });
      await baseVolume.load();

      // Full TotalSeg volume.
      const fullSeg = await volumeLoader.createAndCacheVolume(SEG_FULL_VOLUME_ID, {
        imageIds: segImageIds,
      });
      await fullSeg.load();
      fullSegVolumeRef.current = fullSeg;

      // Derived labelmap overlay.
      const derived = await volumeLoader.createAndCacheDerivedLabelmapVolume(VOLUME_ID, {
        volumeId: SEG_SELECTED_LABELMAP_VOLUME_ID,
      });
      await derived.load?.();
      derivedLabelmapVolumeRef.current = derived;

      if (cancelled) return;

      // Zaregistruj segmentation (labelmap representation).
      await segmentation.addSegmentations([
        {
          segmentationId: SEGMENTATION_ID,
          representation: {
            type: csToolsEnums.SegmentationRepresentations.Labelmap,
            data: {
              volumeId: SEG_SELECTED_LABELMAP_VOLUME_ID,
            },
          },
        },
      ]);

      // Pridaj overlay do všetkých viewportov (vrátane 3D).
      for (const vpId of viewportIds) {
        await segmentation.addSegmentationRepresentations(vpId, [
          {
            segmentationId: SEGMENTATION_ID,
            type: csToolsEnums.SegmentationRepresentations.Labelmap,
          },
        ]);
      }

      activeSegmentationIdRef.current = SEGMENTATION_ID;

      // Default: vypni všetko, čakáme na výber.
      try {
        const d = getScalarData(derivedLabelmapVolumeRef.current);
        if (d) d.fill(0);
      } catch {
      }

      try {
        const re = getRenderingEngine(RENDERING_ENGINE_ID);
        re?.renderViewports?.(viewportIds);
      } catch {
      }
    };

    void init().catch((e) => {
      setError(e?.message ?? "Chyba pri inicializácii segmentation overlay.");
    });

    return () => {
      cancelled = true;
    };
  }, [imageIds, segImageIds, canMpr, viewports]);

  const applyLabelToOverlay = async (label: number | null) => {
    try {
      const fullSeg = fullSegVolumeRef.current;
      const derived = derivedLabelmapVolumeRef.current;
      if (!fullSeg || !derived) return;

      const fullData = getScalarData(fullSeg);
      const derivedData = getScalarData(derived);
      if (!fullData || !derivedData) return;

      if (!label) {
        derivedData.fill(0);
      } else if (pickMode === "all") {
        derivedData.set(fullData);
      } else {
        derivedData.fill(0);

        const N = fullData.length;
        const chunk = 1_000_000;
        for (let i = 0; i < N; i += chunk) {
          const end = Math.min(N, i + chunk);
          for (let j = i; j < end; j++) {
            if (fullData[j] === label) derivedData[j] = 1;
          }
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      try {
        const re = getRenderingEngine(RENDERING_ENGINE_ID);
        re?.renderViewports?.(viewports.map((v) => v.id));
      } catch {
      }
    } catch {
    }
  };

  // Keď zmeníš label alebo režim, prepočítaj overlay.
  useEffect(() => {
    if (!segImageIds.length) return;
    void applyLabelToOverlay(selectedLabel);
  }, [selectedLabel, pickMode]);

  // Klik do viewportu: nájdi label v full segmentation a nastav ho.
  useEffect(() => {
    if (!segImageIds.length) return;

    const el = activeViewportElRef.current;
    if (!el) return;

    const onClick = async (ev: MouseEvent) => {
      try {
        const re = getRenderingEngine(RENDERING_ENGINE_ID);
        if (!re) return;

        const vpId = activeViewportId ?? viewports[0]?.id;
        const vp: any = vpId ? re.getViewport(vpId) : null;
        if (!vp?.canvasToWorld) return;

        const rect = el.getBoundingClientRect();
        const x = ev.clientX - rect.left;
        const y = ev.clientY - rect.top;
        const world = vp.canvasToWorld([x, y]);
        if (!Array.isArray(world) || world.length < 3) return;

        const fullSeg = fullSegVolumeRef.current;
        if (!fullSeg) return;
        const data = getScalarData(fullSeg);
        const dims = getDimensions(fullSeg);
        if (!data || !dims) return;

        const w2i = fullSeg?.imageData?.worldToIndex || fullSeg?.worldToIndex;
        if (typeof w2i !== "function") return;
        const ijk = w2i.call(fullSeg?.imageData ?? fullSeg, world);
        if (!Array.isArray(ijk) || ijk.length < 3) return;

        const i = clampInt(ijk[0], 0, dims[0] - 1);
        const j = clampInt(ijk[1], 0, dims[1] - 1);
        const k = clampInt(ijk[2], 0, dims[2] - 1);
        const idx = i + j * dims[0] + k * dims[0] * dims[1];
        const label = Number(data[idx] ?? 0);

        if (label > 0) setSelectedLabel(label);
      } catch {
      }
    };

    el.addEventListener("click", onClick);
    return () => el.removeEventListener("click", onClick);
  }, [activeViewportId, segImageIds, viewports]);

  const selectedLabelName =
    selectedLabel != null ? TOTALSEG_LABELS[selectedLabel] ?? `label_${selectedLabel}` : null;

  return (
    <div className={`${card} h-full min-h-0 overflow-hidden`}
      style={{ display: "grid", gridTemplateColumns: "360px 1fr" }}
    >
      <div className="h-full min-h-0 overflow-auto border-r border-white/10 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-zinc-50">Education. Learning</div>
            <div className="mt-1 text-xs text-zinc-400">
              CT + TotalSegmentator overlay. Vyber orgán, alebo klikni priamo do obrazu.
            </div>
          </div>
          <span className="rounded-md border border-white/10 bg-black/20 px-2 py-1 text-[11px] text-zinc-300">
            Demo
          </span>
        </div>

        {error ? (
          <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
            {error}
          </div>
        ) : null}

        <div className="mt-5 flex flex-col gap-3">
          <div className="text-xs font-semibold text-zinc-300">CT dataset</div>

          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} onClick={loadDemoCt} disabled={isLoadingCt}>
              Načítať CT demo
            </button>
            <label className={btn}>
              Nahrať CT (.zip)
              <input
                type="file"
                accept=".zip,.dcm,application/zip"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onCtUpload(f);
                }}
              />
            </label>
          </div>

          {seriesList.length > 1 ? (
            <div>
              <div className="mt-2 text-xs text-zinc-400">Séria</div>
              <select
                className={field}
                value={selectedSeries?.seriesInstanceUid ?? ""}
                onChange={(e) => {
                  const uid = e.target.value;
                  const found = seriesList.find((s) => s.seriesInstanceUid === uid) ?? null;
                  setSelectedSeries(found);
                  setImageIds(found ? sortSeriesImageIds(found) : []);
                }}
              >
                {seriesList.map((s) => (
                  <option key={s.seriesInstanceUid} value={s.seriesInstanceUid}>
                    {(s.modality ? `${s.modality} ` : "") +
                      `(${s.instances.length}) ` +
                      s.seriesInstanceUid}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>

        <div className="mt-6 flex flex-col gap-3">
          <div className="text-xs font-semibold text-zinc-300">TotalSegmentator</div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={btn}
              onClick={loadDemoSeg}
              disabled={!imageIds.length || isLoadingSeg}
              title={!imageIds.length ? "Najprv načítaj CT" : ""}
            >
              Načítať seg demo
            </button>
            <label className={btn}>
              Nahrať seg (.nii/.nii.gz)
              <input
                type="file"
                accept=".nii,.nii.gz,application/gzip,application/octet-stream"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onSegUpload(f);
                }}
              />
            </label>
          </div>

          <div className="mt-1 text-xs text-zinc-400">
            Ak máš multi-label NIfTI (jediný súbor s indexami), toto je presne ono.
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs font-semibold text-zinc-300">Výber orgánu</div>
            <div className="flex items-center gap-2 text-xs text-zinc-300">
              <label className="inline-flex items-center gap-2">
                <input
                  type="radio"
                  name="pickmode"
                  checked={pickMode === "single"}
                  onChange={() => setPickMode("single")}
                />
                Iba vybraný
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="radio"
                  name="pickmode"
                  checked={pickMode === "all"}
                  onChange={() => setPickMode("all")}
                />
                Všetko
              </label>
            </div>
          </div>

          <input
            className={field}
            placeholder="Hľadaj (napr. liver, heart, 51)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            disabled={!segImageIds.length}
          />

          <div className="max-h-[42vh] overflow-auto rounded-xl border border-white/10 bg-black/10">
            {filteredLabelOptions.map((o) => {
              const active = o.id === selectedLabel;
              return (
                <button
                  key={o.id}
                  type="button"
                  className={
                    "w-full px-3 py-2 text-left text-sm transition border-b border-white/5 last:border-b-0 " +
                    (active ? "bg-white/[0.10]" : "hover:bg-white/[0.06]")
                  }
                  onClick={() => setSelectedLabel(o.id)}
                  disabled={!segImageIds.length}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-zinc-100">{o.name}</div>
                    <div className="text-xs text-zinc-400">{o.id}</div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="text-xs text-zinc-400">
            Aktívne: {selectedLabelName ?? "nič"}
          </div>
        </div>
      </div>

      <div className="h-full min-h-0">
        {!imageIds.length ? (
          <div className="h-full flex items-center justify-center text-sm text-zinc-400">
            Najprv načítaj CT. Potom môžeš pridať TotalSegmentator segmentation.
          </div>
        ) : (
          <DynamicLayout
            viewports={viewports}
            renderingEngineId={RENDERING_ENGINE_ID}
            imageIds={imageIds}
            volumeId={VOLUME_ID}
            showCineButtons={false}
            onViewportActivated={onViewportActivated}
          />
        )}
      </div>
    </div>
  );
}
