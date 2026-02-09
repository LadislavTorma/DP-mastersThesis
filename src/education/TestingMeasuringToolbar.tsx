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
} from "react-icons/fa";

type ToolButton = {
  key: string;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
};

export default function TestingMeasuringToolbar({
  toolGroupId,
  requiredToolKey,
}: {
  toolGroupId: string;
  requiredToolKey: string;
}) {
  const btnBase =
    "inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-100 hover:bg-white/[0.08] active:bg-white/[0.10] transition";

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
    </div>
  );
}
