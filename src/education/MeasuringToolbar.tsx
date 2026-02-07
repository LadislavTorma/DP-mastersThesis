import { useMemo } from "react";
import { activateTool, isToolActive } from "../viewer/DCMviewer/ToolService";
import {
  FaAdjust,
  FaArrowsAltV,
  FaBezierCurve,
  FaCircle,
  FaCrosshairs,
  FaHandPaper,
  FaRuler,
  FaSearchPlus,
  FaVectorSquare,
} from "react-icons/fa";

type ToolButton = {
  key: string;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
};

export default function MeasuringToolbar({ toolGroupId }: { toolGroupId: string }) {
  const btnBase =
    "inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-100 hover:bg-white/[0.08] active:bg-white/[0.10] transition";

  const tools = useMemo<ToolButton[]>(
    () => [
      { key: "Pan", label: "Pan", Icon: FaHandPaper },
      { key: "Zoom", label: "Zoom", Icon: FaSearchPlus },
      { key: "WindowLevel", label: "Window/Level", Icon: FaAdjust },
      { key: "StackScroll", label: "Scroll", Icon: FaArrowsAltV },
      { key: "Length", label: "Length", Icon: FaRuler },
      { key: "CobbAngle", label: "Angle", Icon: FaBezierCurve },
      { key: "Bidirectional", label: "Bidirectional", Icon: FaCrosshairs },
      { key: "RectangleROI", label: "Rectangle ROI", Icon: FaVectorSquare },
      { key: "EllipticalROI", label: "Ellipse ROI", Icon: FaCircle },
      { key: "Probe", label: "Probe", Icon: FaCrosshairs },
    ],
    []
  );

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
    </div>
  );
}
