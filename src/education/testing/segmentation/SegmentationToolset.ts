import { useMemo } from "react";
import { Enums, getRenderingEngine } from "@cornerstonejs/core";
import { Enums as csToolsEnums } from "@cornerstonejs/tools";

import { createToolGroup } from "../../../viewer/DCMviewer/ToolService";
import { defaultToolGroups } from "../../../viewer/DCMviewer/DefaultToolGroups";
import { mpr3dPrimaryLayout } from "../../../viewer/DCMviewer/mpr3dPrimaryLayout";

import type { TestingToolset } from "../core/TestingViewer";
import type { SegmentationCandidate } from "./useSegmentationSession";

export const SEGMENTATION_RENDERING_ENGINE_ID = "myRenderingEngine";
export const SEGMENTATION_VOLUME_ID = "cornerstoneStreamingImageVolume:segmentationVolume";

const colorsByOrientation: Record<string, string> = {
  axial: "rgb(191,33,47)",
  sagittal: "rgb(0,111,60)",
  coronal: "rgb(38,75,150)",
};

const normalizeOrientationKey = (
  orientation: Enums.OrientationAxis | string | undefined,
  viewportId?: string
): keyof typeof colorsByOrientation | undefined => {
  if (orientation === Enums.OrientationAxis.AXIAL || orientation === "AXIAL" || orientation === "axial") {
    return "axial";
  }
  if (
    orientation === Enums.OrientationAxis.SAGITTAL ||
    orientation === "SAGITTAL" ||
    orientation === "sagittal"
  ) {
    return "sagittal";
  }
  if (
    orientation === Enums.OrientationAxis.CORONAL ||
    orientation === "CORONAL" ||
    orientation === "coronal"
  ) {
    return "coronal";
  }
  if (viewportId) {
    const id = viewportId.toLowerCase();
    if (id.includes("axial")) return "axial";
    if (id.includes("sagittal")) return "sagittal";
    if (id.includes("coronal")) return "coronal";
  }
  return undefined;
};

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
          if (keyFromId) return colorsByOrientation[keyFromId];

          const renderingEngine = getRenderingEngine(renderingEngineId ?? SEGMENTATION_RENDERING_ENGINE_ID);
          if (!renderingEngine) return "black";
          const viewport = renderingEngine.getViewport(viewportId);
          const orientation = (viewport as any)?.options?.orientation as
            | Enums.OrientationAxis
            | string
            | undefined;
          const key = normalizeOrientationKey(orientation, viewportId);
          return (key && colorsByOrientation[key]) ?? "black";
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
