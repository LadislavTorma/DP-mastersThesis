import { useEffect, useMemo, useRef, useState } from "react";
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
import { Toolbar } from "./viewer/DCMviewer/Toolbar";
import {
  buildSeriesIndex,
  pickDefaultSeries,
  sortSeriesImageIds,
  type SeriesRecord,
} from "./viewer/study/studyManager";

// IDs pre Cornerstone: musia byť konzistentné naprieč viewer kódom.
const RENDERING_ENGINE_ID = "myRenderingEngine";

// Volume ID používame pre MPR/3D (stack layout ide bez volume).
const VOLUME_ID = "cornerstoneStreamingImageVolume:myVolume";

// Prepínač layoutu (stack vs. MPR vs. 3D).
type LayoutKey = "stack" | "mpr2x2" | "mpr3d" | "mpr3" | "3d" | "stackMpr";

// UI „tokeny“ – aby sme nemali tie isté Tailwind classy rozhádzané po JSX.
const card =
  "rounded-2xl border border-white/10 bg-white/[0.04] shadow-lg shadow-black/30";
const btn =
  "inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-zinc-100 hover:bg-white/[0.08] active:bg-white/[0.10] transition disabled:opacity-40 disabled:pointer-events-none";
const field =
  "rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-zinc-100 outline-none focus:ring-2 focus:ring-white/10";

export default function ViewerPage() {
  // Cornerstone imageIds – kľúčový vstup pre renderovanie (stack aj volume).
  const [imageIds, setImageIds] = useState<string[]>([]);

  // Nájde sa viac sérií (SeriesInstanceUID) → použijeme select na prepínanie.
  const [seriesList, setSeriesList] = useState<SeriesRecord[]>([]);

  // Aktuálne vybraná séria (ovplyvní imageIds, dostupnosť MPR/3D, a default layout).
  const [selectedSeries, setSelectedSeries] = useState<SeriesRecord | null>(null);

  // Aktuálne zvolený layout UI.
  const [layoutKey, setLayoutKey] = useState<LayoutKey>("stack");

  // Iba UI info – koľko súborov bolo vybraných v dialógu.
  const [pickedFilesCount, setPickedFilesCount] = useState<number>(0);

  // Guard, aby sa tool groupy inicializovali iba raz po nahratí datasetu.
  const toolGroupsCreatedRef = useRef(false);

  // MPR/3D zapíname len pre série vhodné na volume (napr. CT/MR s validnými tagmi).
  const canMpr = selectedSeries?.seriesKind === "VOLUME_CANDIDATE";

  // Vyber konfiguráciu viewportov podľa layoutu.
  const viewports = useMemo(() => {
    if (layoutKey === "mpr3d") return mpr3dPrimaryLayout;
    if (layoutKey === "mpr2x2") return mprGridLayout;
    if (layoutKey === "mpr3") return mpr3Layout;
    if (layoutKey === "3d") return volume3dLayout;
    if (layoutKey === "stackMpr") return stackMprLayout;
    return stackLayout;
  }, [layoutKey]);

  // Stack layout nepoužíva volumeId; MPR/3D ho potrebuje.
  const volumeIdToUse = layoutKey === "stack" ? undefined : VOLUME_ID;

  const toolbarToolGroupId = useMemo(() => {
    if (layoutKey === "stack") return defaultToolGroups.stackToolGroup.toolGroupId;
    if (layoutKey === "3d") return defaultToolGroups.volume3dToolGroup.toolGroupId;
    return defaultToolGroups.volumeToolGroup.toolGroupId;
  }, [layoutKey]);


  const getActiveViewportElement = () => {
  const el = document.querySelector(".viewportCanvas") as HTMLDivElement | null;
  return el;
  };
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

  // Po výbere súborov:
  // - premeníme súbory → imageIds (handleFileUpload)
  // - z imageIds vyrobíme index sérií
  // - zvolíme „najlepšiu“ sériu a nastavíme layout
  const onPickFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    setPickedFilesCount(files.length);

    const all: string[] = [];
    for (const f of files) {
      const ids = await handleFileUpload(f);
      all.push(...ids);
    }

    // Rozdelenie do sérií + metadáta pre výber default série.
    const index = buildSeriesIndex(all);
    setSeriesList(index);

    // Vyber „najlepšiu“ sériu (heuristika v studyManager).
    const best = pickDefaultSeries(index);
    setSelectedSeries(best);

    // Nastav imageIds a default layout podľa typu série.
    if (best) {
      setImageIds(sortSeriesImageIds(best));
      setLayoutKey(best.defaultLayout === "mpr" ? "mpr3d" : "stack");
    } else {
      setImageIds(all);
      setLayoutKey("stack");
    }

    // Dataset sa zmenil → pri ďalšom renderi chceme znova vytvoriť tool groupy.
    toolGroupsCreatedRef.current = false;
  };

  // Prepnutie série v selecte.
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

    // Séria sa zmenila → reset tool groups (layout/viewporty môžu byť iné).
    toolGroupsCreatedRef.current = false;
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-3">
      {/* Horný panel: upload + výber série + prepínače layoutu */}
      <div className={card + " p-3 flex flex-wrap items-center gap-3"}>
        {/* Upload: skrytý input + viditeľný label ako tlačidlo */}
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

          {/* Hint + krátke metriky (počet súborov / sérií) */}
          <div className="text-xs leading-snug opacity-80">
            <div>
              {pickedFilesCount
                ? `Vybraté súbory: ${pickedFilesCount}`
                : "Vyber .dcm alebo .zip (môžeš označiť viac súborov naraz)"}
            </div>
            {!!seriesList.length && <div className="opacity-70">Nájdené série: {seriesList.length}</div>}
          </div>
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

        {/* Prepínače layoutu (MPR/3D sú zakázané, ak séria nie je volume kandidát) */}
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={() => setLayoutKey("stack")} disabled={!imageIds.length} className={btn}>
            Stack
          </button>

          <button
            type="button"
            onClick={() => setLayoutKey("stackMpr")}
            disabled={!imageIds.length || !canMpr}
            title={
              !canMpr
                ? "Pre MPR potrebuješ CT alebo MR s viacerými slice a správnym IOP/IPP."
                : ""
            }
            className={btn}
          >
            Stack + MPR
          </button>

          <button
            type="button"
            onClick={() => setLayoutKey("mpr3")}
            disabled={!imageIds.length || !canMpr}
            title={
              !canMpr
                ? "Pre MPR potrebuješ CT alebo MR s viacerými slice a správnym IOP/IPP."
                : ""
            }
            className={btn}
          >
            MPR 3
          </button>

          <button
            type="button"
            onClick={() => setLayoutKey("mpr2x2")}
            disabled={!imageIds.length || !canMpr}
            title={
              !canMpr
                ? "Pre MPR a 3D potrebuješ CT alebo MR s viacerými slice a správnym IOP/IPP."
                : ""
            }
            className={btn}
          >
            MPR 2x2
          </button>

          <button
            type="button"
            onClick={() => setLayoutKey("mpr3d")}
            disabled={!imageIds.length || !canMpr}
            title={
              !canMpr
                ? "Pre MPR a 3D potrebuješ CT alebo MR s viacerými slice a správnym IOP/IPP."
                : ""
            }
            className={btn}
          >
            3D + MPR
          </button>

          <button
            type="button"
            onClick={() => setLayoutKey("3d")}
            disabled={!imageIds.length || !canMpr}
            title={
              !canMpr
                ? "Pre 3D potrebuješ CT alebo MR s viacerými slice a správnym IOP/IPP."
                : ""
            }
            className={btn}
          >
            3D
          </button>
        </div>
      </div>

      {/* Edukačný hint, keď je séria nevhodná pre MPR/3D */}
      {!canMpr && selectedSeries && (
        <div className="px-1 text-xs opacity-80">
          Táto séria nie je vhodná na volume render. MPR a 3D sa zapína pre CT alebo MR s viacerými slice a validnými IOP/IPP tagmi.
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
            <Toolbar toolGroupId={toolbarToolGroupId} />
          </div>
        )}
      </div>
    </div>
  );
}
