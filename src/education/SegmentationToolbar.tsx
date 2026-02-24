import { useEffect, useMemo, useState } from "react";
import * as csTools from "@cornerstonejs/tools";
import { activateTool, isToolActive } from "../viewer/DCMviewer/ToolService";
import {
  FaAdjust,
  FaArrowsAltV,
  FaEraser,
  FaHandPaper,
  FaPaintBrush,
  FaSearchPlus,
} from "react-icons/fa";

type ToolButton = {
  key: string;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
};

export default function SegmentationToolbar({ toolGroupId }: { toolGroupId: string }) {
  const [brushSize, setBrushSize] = useState(8);
  const btnBase =
    "inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-100 hover:bg-white/[0.08] active:bg-white/[0.10] transition";

  const tools = useMemo<ToolButton[]>(
    () => [
      { key: "Pan", label: "Pan", Icon: FaHandPaper },
      { key: "Zoom", label: "Zoom", Icon: FaSearchPlus },
      { key: "WindowLevel", label: "Window/Level", Icon: FaAdjust },
      { key: "StackScroll", label: "Scroll", Icon: FaArrowsAltV },
      // Segmentation tools (volume toolgroup)
      { key: "SphereBrush", label: "Brush", Icon: FaPaintBrush },
      { key: "Eraser", label: "Eraser", Icon: FaEraser },
    ],
    []
  );

  useEffect(() => {
    const toolGroup = (csTools as any)?.ToolGroupManager?.getToolGroup?.(toolGroupId);
    if (!toolGroup) return;
    try {
      toolGroup.setToolConfiguration("Brush", { brushSize });
    } catch {
      // ignore
    }
    try {
      toolGroup.setToolConfiguration("SphereBrush", { brushSize });
    } catch {
      // ignore
    }
  }, [brushSize, toolGroupId]);

  return (
    <div className="flex flex-col items-center gap-2">
      {tools.map((t) => {
        const active = isToolActive(toolGroupId, t.key);
        const Icon = t.Icon;
        return (
          <button
            key={t.key}
            type="button"
            onClick={() => activateTool(toolGroupId, t.key)}
            className={active ? btnBase + " bg-white/[0.10]" : btnBase}
            aria-pressed={active}
            aria-label={t.label}
            title={t.label}
          >
            <Icon className="h-4 w-4" />
          </button>
        );
      })}

      <div className="mt-2 w-full">
        <div className="text-[11px] text-zinc-300">Brush size: {brushSize}</div>
        <input
          type="range"
          min={1}
          max={60}
          step={1}
          value={brushSize}
          onChange={(e) => setBrushSize(Number(e.target.value))}
          className="mt-1 w-full"
        />
      </div>
    </div>
  );
}
