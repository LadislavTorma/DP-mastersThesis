import { Enums } from "@cornerstonejs/core";
import { defaultToolGroups } from "../DCMviewer/DefaultToolGroups";
import type { ViewportConfig } from "../DCMviewer/ViewportLayoutTypes";

// 3x MPR without 3D (three orthographic slices side by side)
export const mpr3Layout: ViewportConfig[] = [
  {
    id: "CT_AXIAL",
    x: 0,
    y: 0,
    w: 4,
    h: 12,
    viewportType: Enums.ViewportType.ORTHOGRAPHIC,
    orientation: Enums.OrientationAxis.AXIAL,
    toolGroup: defaultToolGroups.volumeToolGroup.toolGroupId,
  },
  {
    id: "CT_SAGITTAL",
    x: 4,
    y: 0,
    w: 4,
    h: 12,
    viewportType: Enums.ViewportType.ORTHOGRAPHIC,
    orientation: Enums.OrientationAxis.SAGITTAL,
    toolGroup: defaultToolGroups.volumeToolGroup.toolGroupId,
  },
  {
    id: "CT_CORONAL",
    x: 8,
    y: 0,
    w: 4,
    h: 12,
    viewportType: Enums.ViewportType.ORTHOGRAPHIC,
    orientation: Enums.OrientationAxis.CORONAL,
    toolGroup: defaultToolGroups.volumeToolGroup.toolGroupId,
  },
];
