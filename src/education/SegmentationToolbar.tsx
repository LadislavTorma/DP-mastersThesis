import { useMemo, useState } from "react";
import {
  FaAdjust,
  FaArrowsAltV,
  FaEraser,
  FaHandPaper,
  FaPaintBrush,
  FaSearchPlus,
} from "react-icons/fa";
import ToolButtonsColumn from "./toolbars/ToolButtonsColumn";
import type { ToolButton } from "./toolbars/toolbarPrimitives";
import { useBrushSizeConfig } from "./toolbars/useBrushSizeConfig";

export default function SegmentationToolbar({ toolGroupId }: { toolGroupId: string }) {
  const [brushSize, setBrushSize] = useState(8);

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

  useBrushSizeConfig(toolGroupId, brushSize);

  return (
    <div className="flex flex-col items-center gap-2">
      <ToolButtonsColumn toolGroupId={toolGroupId} tools={tools} />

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
