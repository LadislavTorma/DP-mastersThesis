import { useMemo } from "react";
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
import ToolButtonsColumn from "./toolbars/ToolButtonsColumn";
import type { ToolButton } from "./toolbars/toolbarPrimitives";

export default function MeasuringToolbar({ toolGroupId }: { toolGroupId: string }) {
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
      <ToolButtonsColumn toolGroupId={toolGroupId} tools={tools} />
    </div>
  );
}
