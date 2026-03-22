import { useEffect } from "react";
import * as csTools from "@cornerstonejs/tools";

export function useBrushSizeConfig(toolGroupId: string, brushSize: number) {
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
}