import { useMemo, useRef, useState } from "react";
import DynamicLayout from "./viewer/DCMviewer/DynamicLayout";
import { handleFileUpload } from "./viewer/DCMloader/loadFromFileUtils";
import { createToolGroup } from "./viewer/DCMviewer/ToolService";
import { defaultToolGroups } from "./viewer/DCMviewer/DefaultToolGroups";
import { mprGridLayout } from "./viewer/DCMviewer/mprGridLayout";
import { stackLayout } from "./viewer/DCMviewer/stackLayout";
import { mpr3dPrimaryLayout } from "./viewer/DCMviewer/mpr3dPrimaryLayout";
import {
  buildSeriesIndex,
  pickDefaultSeries,
  sortSeriesImageIds,
  type SeriesRecord,
} from "./viewer/study/studyManager";

const RENDERING_ENGINE_ID = "myRenderingEngine";
const VOLUME_ID = "cornerstoneStreamingImageVolume:myVolume";

type LayoutKey = "stack" | "mpr2x2" | "mpr3d";

export default function ViewerPage() {
  const [imageIds, setImageIds] = useState<string[]>([]);
  const [seriesList, setSeriesList] = useState<SeriesRecord[]>([]);
  const [selectedSeries, setSelectedSeries] = useState<SeriesRecord | null>(null);
  const [layoutKey, setLayoutKey] = useState<LayoutKey>("stack");

  const toolGroupsCreatedRef = useRef(false);

  const canMpr = selectedSeries?.seriesKind === "VOLUME_CANDIDATE";

  const viewports = useMemo(() => {
    if (layoutKey === "mpr3d") return mpr3dPrimaryLayout;
    if (layoutKey === "mpr2x2") return mprGridLayout;
    return stackLayout;
  }, [layoutKey]);

  const volumeIdToUse = layoutKey === "stack" ? undefined : VOLUME_ID;

  const onPickFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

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
  };

  if (imageIds.length && !toolGroupsCreatedRef.current) {
    createToolGroup(defaultToolGroups.volumeToolGroup, VOLUME_ID);
    createToolGroup(defaultToolGroups.volume3dToolGroup, VOLUME_ID);
    createToolGroup(defaultToolGroups.stackToolGroup, VOLUME_ID);
    toolGroupsCreatedRef.current = true;
  }

  return (
    <div style={{ height: "100vh", display: "flex", flexDirection: "column" }}>
      <div style={{ padding: 12, display: "flex", gap: 12, alignItems: "center" }}>
        <input type="file" multiple onChange={onPickFiles} />

        {seriesList.length > 0 && (
          <select
            value={selectedSeries?.seriesInstanceUid ?? ""}
            onChange={(e) => onSelectSeries(e.target.value)}
          >
            {seriesList.map((s) => (
              <option key={s.seriesInstanceUid} value={s.seriesInstanceUid}>
                {(s.modality ?? "NA").toUpperCase()} | {s.instances.length} | {s.seriesKind}
              </option>
            ))}
          </select>
        )}

        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <button
            type="button"
            onClick={() => setLayoutKey("stack")}
            disabled={!imageIds.length}
          >
            Stack
          </button>

          <button
            type="button"
            onClick={() => setLayoutKey("mpr2x2")}
            disabled={!imageIds.length || !canMpr}
            title={!canMpr ? "Pre MPR a 3D potrebuješ CT alebo MR s viacerými slice a správnym IOP/IPP." : ""}
          >
            MPR 2x2
          </button>

          <button
            type="button"
            onClick={() => setLayoutKey("mpr3d")}
            disabled={!imageIds.length || !canMpr}
            title={!canMpr ? "Pre MPR a 3D potrebuješ CT alebo MR s viacerými slice a správnym IOP/IPP." : ""}
          >
            3D + MPR
          </button>
        </div>
      </div>

      {!canMpr && selectedSeries && (
        <div style={{ padding: "0 12px 12px 12px", fontSize: 12, opacity: 0.8 }}>
          Táto séria nie je vhodná na volume render. MPR a 3D sa zapína pre CT/MR s viacerými slice a validnými IOP/IPP tagmi.
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0 }}>
        {imageIds.length ? (
          <DynamicLayout
            viewports={viewports}
            renderingEngineId={RENDERING_ENGINE_ID}
            imageIds={imageIds}
            volumeId={volumeIdToUse}
            showCineButtons={selectedSeries?.showCine}
          />
        ) : (
          <div style={{ padding: 12 }}>Vyber DICOM súbory.</div>
        )}
      </div>
    </div>
  );
}
