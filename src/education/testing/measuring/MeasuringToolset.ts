import { useMemo } from "react";
import { Enums, getRenderingEngine } from "@cornerstonejs/core";
import { Enums as csToolsEnums } from "@cornerstonejs/tools";

import { createToolGroup } from "../../../viewer/DCMviewer/ToolService";
import { defaultToolGroups } from "../../../viewer/DCMviewer/DefaultToolGroups";
import { mpr3dPrimaryLayout } from "../../../viewer/DCMviewer/mpr3dPrimaryLayout";

import type { TestingToolset } from "../core/TestingViewer";
import { extractCandidate, type MeasurementCandidate } from "./measuringCandidate";

// IDs pre Cornerstone: musia byť konzistentné naprieč viewer kódom.
export const MEASURING_RENDERING_ENGINE_ID = "myRenderingEngine";
export const MEASURING_VOLUME_ID = "cornerstoneStreamingImageVolume:measuringVolume";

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

// Tool group pre MPR (volume) s MPR lines + meracie nástroje.
export const MEASURING_VOLUME_TOOLGROUP = {
  toolGroupId: "MEASURING_VOLUME_TOOLGROUP",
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

          const renderingEngine = getRenderingEngine(renderingEngineId ?? MEASURING_RENDERING_ENGINE_ID);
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
    { key: "Length", tooltype: "passive" },
    { key: "CobbAngle", tooltype: "passive" },
    { key: "Bidirectional", tooltype: "passive" },
    { key: "RectangleROI", tooltype: "passive" },
    { key: "EllipticalROI", tooltype: "passive" },
    { key: "Probe", tooltype: "passive" },
  ],
} as const;

const measuringViewports = mpr3dPrimaryLayout.map((vp) => {
  if (vp.viewportType === Enums.ViewportType.VOLUME_3D) return vp;
  return { ...vp, toolGroup: MEASURING_VOLUME_TOOLGROUP.toolGroupId };
});

export function useMeasuringToolset(): TestingToolset<MeasurementCandidate> {
  return useMemo(() => {
    return {
      renderingEngineId: MEASURING_RENDERING_ENGINE_ID,
      volumeId: MEASURING_VOLUME_ID,
      viewports: measuringViewports,
      ensureToolGroups: () => {
        createToolGroup(MEASURING_VOLUME_TOOLGROUP as any, MEASURING_VOLUME_ID);
        createToolGroup(defaultToolGroups.volume3dToolGroup, MEASURING_VOLUME_ID);
      },
      extractCandidate: (detail: unknown) => {
        const c = extractCandidate(detail as any, undefined);
        return c ?? null;
      },
    };
  }, []);
}
