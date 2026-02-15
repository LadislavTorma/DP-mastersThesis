import { useMemo } from "react";
import { activateTool, isToolActive } from "../viewer/DCMviewer/ToolService";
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

type ToolButton = {
  key: string;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
};

export default function TestingMeasuringToolbar({
  toolGroupId,
  requiredToolKey,
  onResetAll,
  onUndoLast,
  canUndo,
}: {
  toolGroupId: string;
  requiredToolKey: string;
  onResetAll: () => void;
  onUndoLast: () => void;
  canUndo: boolean;
}) {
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
      {tools.map(({ key, label, Icon }) => {
        const active = isToolActive(toolGroupId, key);
        return (
          <button
            key={key}
            type="button"
            title={label}
            className={btnBase + (active ? " ring-2 ring-white/20 bg-white/[0.10]" : "")}
            onClick={() => activateTool(toolGroupId, key)}
          >
            <Icon className="text-lg" />
          </button>
        );
      })}

      <div className="my-1 h-px w-full bg-white/10" />

      <button
        type="button"
        title={canUndo ? "Zmazať posledné meranie" : "Nie je čo mazať"}
        className={
          btnAction +
          (canUndo ? "" : " opacity-40 cursor-not-allowed")
        }
        onClick={onUndoLast}
        disabled={!canUndo}
        aria-disabled={!canUndo}
      >
        <FaUndoAlt className="text-lg" />
      </button>

      <button
        type="button"
        title="Resetovať meranie"
        className={btnDanger}
        onClick={onResetAll}
      >
        <FaSyncAlt className="text-lg" />
      </button>
    </div>
  );
}
