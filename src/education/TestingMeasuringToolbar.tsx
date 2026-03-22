import { useMemo } from "react";
import {
  FaAdjust,
  FaArrowsAltV,
  FaBezierCurve,
  FaCircle,
  FaHandPaper,
  FaRuler,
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

export default function TestingMeasuringToolbar({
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
  const tools = useMemo<ToolButton[]>(() => {
    const base: ToolButton[] = [
      { key: "Pan", label: "Pan", Icon: FaHandPaper },
      { key: "Zoom", label: "Zoom", Icon: FaSearchPlus },
      { key: "WindowLevel", label: "Window/Level", Icon: FaAdjust },
      { key: "StackScroll", label: "Scroll", Icon: FaArrowsAltV },
    ];

    const required: Record<string, ToolButton> = {
      Length: { key: "Length", label: "Length", Icon: FaRuler },
      CobbAngle: { key: "CobbAngle", label: "Angle", Icon: FaBezierCurve },
      EllipticalROI: { key: "EllipticalROI", label: "Ellipse ROI", Icon: FaCircle },
    };

    const r = required[requiredToolKey];
    return r ? [...base, r] : base;
  }, [requiredToolKey]);

  return (
    <div className="flex flex-col gap-2">
      <ToolButtonsColumn toolGroupId={toolGroupId} tools={tools} disabled={disabled} />

      <div className="my-1 h-px w-full bg-white/10" />

      <button
        type="button"
        title={disabled ? "Start the task to enable tools" : canUndo ? "Delete the last measurement" : "Nothing to delete"}
        className={
          toolbarBtnAction +
          (canUndo && !disabled ? "" : " opacity-40 cursor-not-allowed")
        }
        onClick={onUndoLast}
        disabled={!canUndo || disabled}
        aria-disabled={!canUndo || disabled}
      >
        <FaUndoAlt className="text-lg" />
      </button>

      <button
        type="button"
        title={disabled ? "Start the task to enable tools" : "Reset measurement"}
        className={toolbarBtnDanger + (disabled ? " opacity-40 cursor-not-allowed" : "")}
        onClick={onResetAll}
        disabled={disabled}
      >
        <FaSyncAlt className="text-lg" />
      </button>
    </div>
  );
}
