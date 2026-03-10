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
  FaSyncAlt,
  FaUndoAlt,
} from "react-icons/fa";

type ToolButton = {
  key: string;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
};

export default function TestingSegmentationToolbar({
  toolGroupId,
  requiredToolKey,
  onResetAll,
  onUndoLast,
  canUndo,
  disabled = false,
}: {
  toolGroupId: string;
  requiredToolKey: string;
  onResetAll: () => void;
  onUndoLast: () => void;
  canUndo: boolean;
  disabled?: boolean;
}) {
  const [brushSize, setBrushSize] = useState(8);
  const btnBase =
    "inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-100 hover:bg-white/[0.08] active:bg-white/[0.10] transition";

  const btnAction =
    "inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.02] text-zinc-200 hover:bg-white/[0.08] active:bg-white/[0.10] transition";

  const btnDanger =
    "inline-flex h-10 w-10 items-center justify-center rounded-xl border border-red-400/30 bg-red-500/10 text-red-200 hover:bg-red-500/20 active:bg-red-500/30 transition";

  const tools = useMemo<ToolButton[]>(() => {
    const base: ToolButton[] = [
      { key: "Pan", label: "Pan", Icon: FaHandPaper },
      { key: "Zoom", label: "Zoom", Icon: FaSearchPlus },
      { key: "WindowLevel", label: "Window/Level", Icon: FaAdjust },
      { key: "StackScroll", label: "Scroll", Icon: FaArrowsAltV },
    ];

    const segmentation: Record<string, ToolButton> = {
      SphereBrush: { key: "SphereBrush", label: "Brush", Icon: FaPaintBrush },
      Eraser: { key: "Eraser", label: "Eraser", Icon: FaEraser },
    };

    const required = segmentation[requiredToolKey];
    return required ? [...base, required] : [...base, ...Object.values(segmentation)];
  }, [requiredToolKey]);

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
    <div className="flex flex-col gap-2">
      {tools.map(({ key, label, Icon }) => {
        const active = isToolActive(toolGroupId, key);
        return (
          <button
            key={key}
            type="button"
            title={disabled ? "Start the task to enable tools" : label}
            className={btnBase + (active ? " ring-2 ring-white/20 bg-white/[0.10]" : "") + (disabled ? " opacity-40 cursor-not-allowed" : "")}
            onClick={() => {
              if (disabled) return;
              activateTool(toolGroupId, key);
            }}
            disabled={disabled}
          >
            <Icon className="text-lg" />
          </button>
        );
      })}

      <div className="my-1 h-px w-full bg-white/10" />

      <button
        type="button"
        title={disabled ? "Start the task to enable tools" : canUndo ? "Zmazat segmentaciu" : "Nie je co mazat"}
        className={btnAction + (canUndo && !disabled ? "" : " opacity-40 cursor-not-allowed")}
        onClick={onUndoLast}
        disabled={!canUndo || disabled}
        aria-disabled={!canUndo || disabled}
      >
        <FaUndoAlt className="text-lg" />
      </button>

      <button
        type="button"
        title={disabled ? "Start the task to enable tools" : "Resetovat segmentaciu"}
        className={btnDanger + (disabled ? " opacity-40 cursor-not-allowed" : "")}
        onClick={onResetAll}
        disabled={disabled}
      >
        <FaSyncAlt className="text-lg" />
      </button>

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
          disabled={disabled}
        />
      </div>
    </div>
  );
}
