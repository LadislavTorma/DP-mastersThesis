import { useMemo } from "react";
import { Enums, getRenderingEngine } from "@cornerstonejs/core";
import { Enums as csToolsEnums } from "@cornerstonejs/tools";

import { createToolGroup } from "../../../viewer/DCMviewer/ToolService";
import { defaultToolGroups } from "../../../viewer/DCMviewer/DefaultToolGroups";
import { mpr3dPrimaryLayout } from "../../../viewer/DCMviewer/mpr3dPrimaryLayout";

import type { TestingToolset } from "../core/TestingViewer";
import type { SegmentationCandidate } from "./useSegmentationSession";
import { normalizeOrientationKey, ORIENTATION_COLORS } from "../core/orientationUtils";

export const SEGMENTATION_RENDERING_ENGINE_ID = "myRenderingEngine";
export const SEGMENTATION_VOLUME_ID = "cornerstoneStreamingImageVolume:segmentationVolume";

export const SEGMENTATION_VOLUME_TOOLGROUP = {
  toolGroupId: "SEGMENTATION_VOLUME_TOOLGROUP",
  tools: [
    {
      key: "Pan",
      tooltype: "active",
      options: { bindings: [{ mouseButton: csToolsEnums.MouseBindings.Auxiliary }] },
    },
    {
      key: "Zoom",
      tooltype: "active",
      options: {
        bindings: [
          {
            mouseButton: csToolsEnums.MouseBindings.Wheel,
            modifierKey: csToolsEnums.KeyboardBindings.Ctrl,
          },
        ],
      },
    },
    {
      key: "WindowLevel",
      tooltype: "active",
      options: { bindings: [{ mouseButton: csToolsEnums.MouseBindings.Secondary }] },
    },
    {
      key: "StackScroll",
      tooltype: "active",
      options: { bindings: [{ mouseButton: csToolsEnums.MouseBindings.Wheel }] },
    },
    {
      key: "MprLines",
      tooltype: "active",
      options: {
        bindings: [
          {
            mouseButton: csToolsEnums.MouseBindings.Primary,
            modifierKey: csToolsEnums.KeyboardBindings.Shift,
          },
        ],
        getReferenceLineColor(viewportId: string, renderingEngineId?: string): string {
          const keyFromId = normalizeOrientationKey(undefined, viewportId);
          if (keyFromId) return ORIENTATION_COLORS[keyFromId];

          const renderingEngine = getRenderingEngine(renderingEngineId ?? SEGMENTATION_RENDERING_ENGINE_ID);
          if (!renderingEngine) return "black";
          const viewport = renderingEngine.getViewport(viewportId);
          const orientation = (viewport as any)?.options?.orientation as
            | Enums.OrientationAxis
            | string
            | undefined;
          const key = normalizeOrientationKey(orientation, viewportId);
          return (key && ORIENTATION_COLORS[key]) ?? "black";
        },
      },
    },
    {
      key: "SphereBrush",
      tooltype: "active",
      parentTool: "Brush",
      options: {
        bindings: [{ mouseButton: csToolsEnums.MouseBindings.Primary }],
        activeStrategy: "FILL_INSIDE_CIRCLE",
      },
    },
    {
      key: "Eraser",
      tooltype: "active",
      options: {
        bindings: [
          {
            mouseButton: csToolsEnums.MouseBindings.Primary,
            modifierKey: csToolsEnums.KeyboardBindings.Alt,
          },
        ],
      },
    },
  ],
} as const;

const segmentationViewports = mpr3dPrimaryLayout.map((vp) => {
  if (vp.viewportType === Enums.ViewportType.VOLUME_3D) return vp;
  return { ...vp, toolGroup: SEGMENTATION_VOLUME_TOOLGROUP.toolGroupId };
});

export function useSegmentationToolset(): TestingToolset<SegmentationCandidate> {
  return useMemo(() => {
    return {
      renderingEngineId: SEGMENTATION_RENDERING_ENGINE_ID,
      volumeId: SEGMENTATION_VOLUME_ID,
      viewports: segmentationViewports,
      ensureToolGroups: () => {
        createToolGroup(SEGMENTATION_VOLUME_TOOLGROUP as any, SEGMENTATION_VOLUME_ID);
        createToolGroup(defaultToolGroups.volume3dToolGroup, SEGMENTATION_VOLUME_ID);
      },
      extractCandidate: () => null,
    };
  }, []);
}
