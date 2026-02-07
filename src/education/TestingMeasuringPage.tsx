import { useEffect, useMemo, useRef, useState } from "react";
import { Enums } from "@cornerstonejs/core";
import DynamicLayout from "../viewer/DCMviewer/DynamicLayout";
import type { ViewportConfig } from "../viewer/DCMviewer/ViewportLayoutTypes";
import { handleFileUpload } from "../viewer/DCMloader/loadFromFileUtils";
import { createToolGroup } from "../viewer/DCMviewer/ToolService";
import MeasuringToolbar from "./MeasuringToolbar";
import { Enums as csToolsEnums } from "@cornerstonejs/tools";

// IDs pre Cornerstone: musia byť konzistentné naprieč viewer kódom.
const RENDERING_ENGINE_ID = "myRenderingEngine";
const VOLUME_ID = "cornerstoneStreamingImageVolume:measuringVolume";

type MeasuringStep = {
  key: string;
  title: string;
  assetPath: string;
  hint: string;
};

const STEPS: MeasuringStep[] = [
  {
    key: "step-1",
    title: "Step 1",
    assetPath: "education/measuring/step1.zip",
    hint: "Zvoľ Length a zmeraj vzdialenosť medzi dvoma bodmi (napr. priemer cievy).",
  },
  {
    key: "step-2",
    title: "Step 2",
    assetPath: "education/measuring/step2.zip",
    hint: "Zvoľ Angle (CobbAngle) a zmeraj uhol medzi dvoma čiarami.",
  },
];

// UI tokeny
const card =
  "rounded-2xl border border-white/10 bg-white/[0.04] shadow-lg shadow-black/30";
const btn =
  "inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-zinc-100 hover:bg-white/[0.08] active:bg-white/[0.10] transition disabled:opacity-40 disabled:pointer-events-none";
const field =
  "w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-zinc-100 outline-none focus:ring-2 focus:ring-white/10";

function resolveAssetUrl(path: string) {
  return new URL(`/${path}`, window.location.origin).toString();
}

// Tool group pre merania.
// Kľúčové je, aby ľavé tlačidlo bolo voľné pre meracie nástroje.
const MEASURING_STACK_TOOLGROUP = {
  toolGroupId: "MEASURING_STACK_TOOLGROUP",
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
    // Meracie nástroje necháme ako passive, aktivujú sa cez toolbar.
    { key: "Length", tooltype: "passive" },
    { key: "CobbAngle", tooltype: "passive" },
    { key: "Bidirectional", tooltype: "passive" },
    { key: "RectangleROI", tooltype: "passive" },
    { key: "EllipticalROI", tooltype: "passive" },
    { key: "Probe", tooltype: "passive" },
  ],
} as const;

export default function TestingMeasuringPage() {
  const [stepIndex, setStepIndex] = useState<number>(0);
  const step = STEPS[stepIndex];

  const [imageIds, setImageIds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toolGroupsCreatedRef = useRef(false);

  const viewports: ViewportConfig[] = useMemo(
    () => [
      {
        id: "stack",
        x: 0,
        y: 0,
        w: 12,
        h: 12,
        viewportType: Enums.ViewportType.STACK,
        orientation: Enums.OrientationAxis.AXIAL,
        toolGroup: MEASURING_STACK_TOOLGROUP.toolGroupId,
      },
    ],
    []
  );

  useEffect(() => {
    if (!imageIds.length) return;
    if (toolGroupsCreatedRef.current) return;

    createToolGroup(MEASURING_STACK_TOOLGROUP as any, VOLUME_ID);
    toolGroupsCreatedRef.current = true;
  }, [imageIds]);

  const loadStepDataset = async () => {
    setError(null);
    setIsLoading(true);
    try {
      const url = resolveAssetUrl(step.assetPath);
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(
          `Dataset pre ${step.title} sa nenašiel (${res.status}). Skús nahrať vlastný .zip.`
        );
      }
      const blob = await res.blob();
      const file = new File([blob], `${step.key}.zip`, { type: "application/zip" });
      const ids = await handleFileUpload(file);
      if (!ids?.length) throw new Error("Dataset je prázdny alebo sa nedal spracovať.");
      setImageIds(ids);
    } catch (e: any) {
      setError(e?.message ?? "Chyba pri načítaní datasetu.");
    } finally {
      setIsLoading(false);
    }
  };

  const onUpload = async (file: File) => {
    setError(null);
    setIsLoading(true);
    try {
      const ids = await handleFileUpload(file);
      if (!ids?.length) throw new Error("Súbor je prázdny alebo sa nedal spracovať.");
      setImageIds(ids);
    } catch (e: any) {
      setError(e?.message ?? "Chyba pri nahratí súboru.");
    } finally {
      setIsLoading(false);
    }
  };

  // Pri zmene stepu vyčisti viewer.
  useEffect(() => {
    setImageIds([]);
    setError(null);
  }, [stepIndex]);

  return (
    <div
      className={`${card} h-full min-h-0 overflow-hidden`}
      style={{ display: "grid", gridTemplateColumns: "360px 1fr" }}
    >
      <div className="h-full min-h-0 overflow-auto border-r border-white/10 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-zinc-50">Education. Testing. Measuring</div>
            <div className="mt-1 text-xs text-zinc-400">
              Tu si používateľ trénuje meracie nástroje (Length, Angle, ROI, Probe).
            </div>
          </div>
          <span className="rounded-md border border-white/10 bg-black/20 px-2 py-1 text-[11px] text-zinc-300">
            Stack
          </span>
        </div>

        {error ? (
          <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
            {error}
          </div>
        ) : null}

        <div className="mt-5 flex flex-col gap-3">
          <div className="text-xs font-semibold text-zinc-300">Krok</div>
          <select
            className={field}
            value={stepIndex}
            onChange={(e) => setStepIndex(Number(e.target.value))}
          >
            {STEPS.map((s, idx) => (
              <option key={s.key} value={idx}>
                {s.title}
              </option>
            ))}
          </select>

          <div className="text-sm text-zinc-200">{step.hint}</div>

          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} onClick={loadStepDataset} disabled={isLoading}>
              Načítať dataset
            </button>
            <label className={btn}>
              Nahrať vlastný (.zip)
              <input
                type="file"
                accept=".zip,.dcm,application/zip"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onUpload(f);
                }}
              />
            </label>
          </div>

          <div className="mt-2 text-xs text-zinc-400">
            Tip. Pan je na stredné tlačidlo, WindowLevel na pravé, scroll je kolieskom.
            Meracie nástroje idú na ľavé.
          </div>
        </div>
      </div>

      <div className="h-full min-h-0" style={{ display: "grid", gridTemplateColumns: "56px 1fr" }}>
        <div className="border-r border-white/10 p-2">
          <MeasuringToolbar toolGroupId={MEASURING_STACK_TOOLGROUP.toolGroupId} />
        </div>

        <div className="h-full min-h-0">
          {!imageIds.length ? (
            <div className="h-full flex items-center justify-center text-sm text-zinc-400">
              Načítaj dataset a potom meraj.
            </div>
          ) : (
            <DynamicLayout
              viewports={viewports}
              renderingEngineId={RENDERING_ENGINE_ID}
              imageIds={imageIds}
              showCineButtons={false}
            />
          )}
        </div>
      </div>
    </div>
  );
}
