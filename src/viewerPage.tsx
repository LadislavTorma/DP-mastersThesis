import { useEffect, useMemo, useRef, useState } from "react";
import { Enums } from "@cornerstonejs/core";

import DynamicLayout from "./viewer/DCMviewer/DynamicLayout";
import { handleFileUpload } from "./viewer/DCMloader/loadFromFileUtils";
import { createToolGroup } from "./viewer/DCMviewer/ToolService";
import { defaultToolGroups } from "./viewer/DCMviewer/DefaultToolGroups";
import { mprGridLayout } from "./viewer/DCMviewer/mprGridLayout";
import { stackLayout } from "./viewer/DCMviewer/stackLayout";
import { mpr3dPrimaryLayout } from "./viewer/DCMviewer/mpr3dPrimaryLayout";
import { mpr3Layout } from "./viewer/DCMviewer/mpr3Layout";
import { volume3dLayout } from "./viewer/DCMviewer/volume3dLayout";
import { stackMprLayout } from "./viewer/DCMviewer/stackMprLayout";
import { Toolbar, type PresetKey } from "./viewer/DCMviewer/Toolbar";
import {
  buildSeriesIndex,
  pickDefaultSeries,
  sortSeriesImageIds,
  type SeriesRecord,
} from "./viewer/study/studyManager";

const RENDERING_ENGINE_ID = "myRenderingEngine";
const VOLUME_ID = "cornerstoneStreamingImageVolume:myVolume";

type LayoutKey = "stack" | "mpr2x2" | "mpr3d" | "mpr3" | "3d" | "stackMpr";

const card =
  "rounded-2xl border border-white/10 bg-white/[0.04] shadow-lg shadow-black/30";
const btn =
  "inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-zinc-100 hover:bg-white/[0.08] active:bg-white/[0.10] transition disabled:opacity-40 disabled:pointer-events-none";
const field =
  "rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-zinc-100 outline-none focus:ring-2 focus:ring-white/10";

export default function ViewerPage() {
  const [imageIds, setImageIds] = useState<string[]>([]);
  const [seriesList, setSeriesList] = useState<SeriesRecord[]>([]);
  const [selectedSeries, setSelectedSeries] = useState<SeriesRecord | null>(null);
  const [layoutKey, setLayoutKey] = useState<LayoutKey>("stack");

  // Preset ovlada iba 3D viewport (VOLUME_3D).
  const [volume3dPreset, setVolume3dPreset] = useState<PresetKey>("default");

  const volume3dPresetId = useMemo(() => {
  switch (volume3dPreset) {
    case "bones":
      return "CT-Coronary-Arteries";
    case "muscles":
      return "CT-Muscle";
    case "lung":
      return "CT-Lung";
    default:
      return "CT-Bone";
    }
  }, [volume3dPreset]);

  const [pickedFilesCount, setPickedFilesCount] = useState<number>(0);
  const toolGroupsCreatedRef = useRef(false);

  // Aktivny viewport pre toolbar cine (pri viac viewportoch).
  const activeViewportElRef = useRef<HTMLDivElement | null>(null);
  const [activeViewportId, setActiveViewportId] = useState<string | null>(null);

  const canMpr = selectedSeries?.seriesKind === "VOLUME_CANDIDATE";

  const viewports = useMemo(() => {
    if (layoutKey === "mpr3d") return mpr3dPrimaryLayout;
    if (layoutKey === "mpr2x2") return mprGridLayout;
    if (layoutKey === "mpr3") return mpr3Layout;
    if (layoutKey === "3d") return volume3dLayout;
    if (layoutKey === "stackMpr") return stackMprLayout;
    return stackLayout;
  }, [layoutKey]);

  const volumeIdToUse = layoutKey === "stack" ? undefined : VOLUME_ID;

  const toolbarToolGroupId = useMemo(() => {
    if (layoutKey === "stack") return defaultToolGroups.stackToolGroup.toolGroupId;
    if (layoutKey === "3d") return defaultToolGroups.volume3dToolGroup.toolGroupId;
    return defaultToolGroups.volumeToolGroup.toolGroupId;
  }, [layoutKey]);

  // Cine chceme pre stack aj MPR, ak je viac nez 1 obrazok.
  // Pre 3D viewport (VOLUME_3D) to nema zmysel, tak ho vypneme, ked je aktivny.
  const cineEnabled = imageIds.length > 1 && activeViewportId !== "VOLUME_3D";
  const showCineButtons = imageIds.length > 1;

  const presetEnabled = useMemo(() => {
    return viewports.some((v) => v.viewportType === Enums.ViewportType.VOLUME_3D);
  }, [viewports]);

  const getActiveViewportElement = () => {
    return (
      activeViewportElRef.current ||
      (document.querySelector(".viewportCanvas") as HTMLDivElement | null)
    );
  };

  const onViewportActivated = (viewportId: string, el: HTMLDivElement) => {
    activeViewportElRef.current = el;
    setActiveViewportId(viewportId);
  };

  useEffect(() => {
    if (!imageIds.length) return;
    if (toolGroupsCreatedRef.current) return;

    createToolGroup(defaultToolGroups.volumeToolGroup, VOLUME_ID);
    createToolGroup(defaultToolGroups.volume3dToolGroup, VOLUME_ID);
    createToolGroup(defaultToolGroups.stackToolGroup, VOLUME_ID);

    toolGroupsCreatedRef.current = true;
  }, [imageIds]);

  const onPickFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    setPickedFilesCount(files.length);

    const all: string[] = [];
    for (const f of files) {
      const ids = await handleFileUpload(f);
      all.push(...ids);
    }

    const index = buildSeriesIndex(all);
    setSeriesList(index);

    const best = pickDefaultSeries(index);
    setSelectedSeries(best);

    if (best) {
      setImageIds(sortSeriesImageIds(best));
      setLayoutKey(best.defaultLayout === "mpr" ? "mpr3d" : "stack");
    } else {
      setImageIds(all);
      setLayoutKey("stack");
    }

    toolGroupsCreatedRef.current = false;
    activeViewportElRef.current = null;
    setActiveViewportId(null);
  };

  const onSelectSeries = (seriesInstanceUid: string) => {
    const s = seriesList.find((x) => x.seriesInstanceUid === seriesInstanceUid) ?? null;
    setSelectedSeries(s);

    if (s) {
      setImageIds(sortSeriesImageIds(s));
      setLayoutKey(s.defaultLayout === "mpr" ? "mpr3d" : "stack");
    } else {
      setImageIds([]);
      setLayoutKey("stack");
    }

    toolGroupsCreatedRef.current = false;
    activeViewportElRef.current = null;
    setActiveViewportId(null);
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-3">
      <div className={card + " p-3 flex flex-wrap items-center gap-3"}>
        <div className="flex items-center gap-3 min-w-[16rem]">
          <input
            id="dicom-upload"
            type="file"
            multiple
            accept=".dcm,.zip,application/dicom"
            onChange={onPickFiles}
            className="sr-only"
          />

          <label htmlFor="dicom-upload" className={btn + " cursor-pointer select-none"}>
            Nahrať DICOM
          </label>

          <div className="text-xs leading-snug opacity-80">
            <div>
              {pickedFilesCount
                ? `Vybraté súbory: ${pickedFilesCount}`
                : "Vyber .dcm alebo .zip (môžeš označiť viac súborov naraz)"}
            </div>
            {!!seriesList.length && (
              <div className="opacity-70">Nájdené série: {seriesList.length}</div>
            )}
          </div>
        </div>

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

        <div className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={() => setLayoutKey("stack")}
            disabled={!imageIds.length}
            className={btn}
          >
            Stack
          </button>

          <button
            type="button"
            onClick={() => setLayoutKey("stackMpr")}
            disabled={!imageIds.length || !canMpr}
            title={!canMpr ? "Pre MPR potrebuješ CT alebo MR s viacerými slice a správnym IOP/IPP." : ""}
            className={btn}
          >
            Stack + MPR
          </button>

          <button
            type="button"
            onClick={() => setLayoutKey("mpr3")}
            disabled={!imageIds.length || !canMpr}
            title={!canMpr ? "Pre MPR potrebuješ CT alebo MR s viacerými slice a správnym IOP/IPP." : ""}
            className={btn}
          >
            MPR 3
          </button>

          <button
            type="button"
            onClick={() => setLayoutKey("mpr2x2")}
            disabled={!imageIds.length || !canMpr}
            title={!canMpr ? "Pre MPR a 3D potrebuješ CT alebo MR s viacerými slice a správnym IOP/IPP." : ""}
            className={btn}
          >
            MPR 2x2
          </button>

          <button
            type="button"
            onClick={() => setLayoutKey("mpr3d")}
            disabled={!imageIds.length || !canMpr}
            title={!canMpr ? "Pre MPR a 3D potrebuješ CT alebo MR s viacerými slice a správnym IOP/IPP." : ""}
            className={btn}
          >
            3D + MPR
          </button>

          <button
            type="button"
            onClick={() => setLayoutKey("3d")}
            disabled={!imageIds.length || !canMpr}
            title={!canMpr ? "Pre 3D potrebuješ CT alebo MR s viacerými slice a správnym IOP/IPP." : ""}
            className={btn}
          >
            3D
          </button>
        </div>
      </div>

      {!canMpr && selectedSeries && (
        <div className="px-1 text-xs opacity-80">
          Táto séria nie je vhodná na volume render. MPR a 3D sa zapína pre CT alebo MR s viacerými slice a validnými IOP/IPP tagmi.
        </div>
      )}

      <div className="flex-1 min-h-0 flex gap-3">
        <div className="flex-1 min-h-0">
          {imageIds.length ? (
            <DynamicLayout
              viewports={viewports}
              renderingEngineId={RENDERING_ENGINE_ID}
              imageIds={imageIds}
              volumeId={volumeIdToUse}
              showCineButtons={showCineButtons}
              volume3dPresetId={presetEnabled ? volume3dPresetId : undefined}
              onViewportActivated={onViewportActivated}
            />
          ) : (
            <div className={card + " p-6 text-sm opacity-80"}>Vyber DICOM súbory.</div>
          )}
        </div>

        {imageIds.length > 0 && (
          <div className={card + " shrink-0 p-2 flex flex-col"}>
            <Toolbar
              toolGroupId={toolbarToolGroupId}
              preset={volume3dPreset}
              onChangePreset={setVolume3dPreset}
              presetEnabled={presetEnabled}
              getActiveViewportElement={getActiveViewportElement}
              cineEnabled={cineEnabled}
            />
          </div>
        )}
      </div>
    </div>
  );
}
