import { useMemo, useState } from "react";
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
import ToolButtonsColumn from "./toolbars/ToolButtonsColumn";
import type { ToolButton } from "./toolbars/toolbarPrimitives";
import {
  toolbarBtnAction,
  toolbarBtnDanger,
} from "./toolbars/toolbarPrimitives";
import { useBrushSizeConfig } from "./toolbars/useBrushSizeConfig";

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

  useBrushSizeConfig(toolGroupId, brushSize);

  return (
    <div className="flex flex-col gap-2">
      <ToolButtonsColumn toolGroupId={toolGroupId} tools={tools} disabled={disabled} />

      <div className="my-1 h-px w-full bg-white/10" />

      <button
        type="button"
        title={disabled ? "Start the task to enable tools" : canUndo ? "Delete segmentation" : "Nothing to delete"}
        className={toolbarBtnAction + (canUndo && !disabled ? "" : " opacity-40 cursor-not-allowed")}
        onClick={onUndoLast}
        disabled={!canUndo || disabled}
        aria-disabled={!canUndo || disabled}
      >
        <FaUndoAlt className="text-lg" />
      </button>

      <button
        type="button"
        title={disabled ? "Start the task to enable tools" : "Reset segmentation"}
        className={toolbarBtnDanger + (disabled ? " opacity-40 cursor-not-allowed" : "")}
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
