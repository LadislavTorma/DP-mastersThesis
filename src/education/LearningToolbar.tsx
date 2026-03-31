import { useMemo } from "react";
import { FaAdjust, FaArrowsAltV, FaHandPaper, FaSearchPlus } from "react-icons/fa";
import ToolButtonsColumn from "./toolbars/ToolButtonsColumn";
import type { ToolButton } from "./toolbars/toolbarPrimitives";

export default function LearningToolbar({ toolGroupId }: { toolGroupId: string }) {
  const tools = useMemo<ToolButton[]>(
    () => [
      { key: "Pan", label: "Pan", Icon: FaHandPaper },
      { key: "Zoom", label: "Zoom", Icon: FaSearchPlus },
      { key: "WindowLevel", label: "Window/Level", Icon: FaAdjust },
      { key: "StackScroll", label: "Scroll", Icon: FaArrowsAltV },
    ],
    []
  );

  return (
    <div className="flex flex-col gap-2">
      <ToolButtonsColumn toolGroupId={toolGroupId} tools={tools} />
    </div>
  );
}
