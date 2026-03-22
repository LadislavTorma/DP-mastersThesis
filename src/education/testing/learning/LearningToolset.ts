import { useMemo } from "react";
import { Enums, getRenderingEngine } from "@cornerstonejs/core";
import { Enums as csToolsEnums } from "@cornerstonejs/tools";

import { createToolGroup } from "../../../viewer/DCMviewer/ToolService";
import { defaultToolGroups } from "../../../viewer/DCMviewer/DefaultToolGroups";
import { mpr3dPrimaryLayout } from "../../../viewer/DCMviewer/mpr3dPrimaryLayout";

import type { TestingToolset } from "../core/TestingViewer";
import { normalizeOrientationKey, ORIENTATION_COLORS } from "../core/orientationUtils";

export const LEARNING_RENDERING_ENGINE_ID = "myRenderingEngine";
export const LEARNING_VOLUME_ID = "cornerstoneStreamingImageVolume:learningVolume";
export const LEARNING_NIFTI_VOLUME_ID = "nifti:learningVolume";

export const LEARNING_VOLUME_TOOLGROUP = {
  toolGroupId: "LEARNING_VOLUME_TOOLGROUP",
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

          const renderingEngine = getRenderingEngine(renderingEngineId ?? LEARNING_RENDERING_ENGINE_ID);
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
  ],
} as const;

const learningViewports = mpr3dPrimaryLayout.map((vp) => {
  if (vp.viewportType === Enums.ViewportType.VOLUME_3D) return vp;
  return { ...vp, toolGroup: LEARNING_VOLUME_TOOLGROUP.toolGroupId };
});

export function useLearningToolset(volumeId = LEARNING_VOLUME_ID): TestingToolset<null> {
  return useMemo(() => {
    return {
      renderingEngineId: LEARNING_RENDERING_ENGINE_ID,
      volumeId,
      viewports: learningViewports,
      ensureToolGroups: () => {
        createToolGroup(LEARNING_VOLUME_TOOLGROUP as any, volumeId);
        createToolGroup(defaultToolGroups.volume3dToolGroup, volumeId);
      },
      extractCandidate: () => null,
    };
  }, [volumeId]);
}
