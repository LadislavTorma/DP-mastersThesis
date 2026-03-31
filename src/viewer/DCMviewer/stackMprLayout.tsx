import { Enums } from "@cornerstonejs/core";
import { defaultToolGroups } from "../DCMviewer/DefaultToolGroups";
import type { ViewportConfig } from "../DCMviewer/ViewportLayoutTypes";

// Hybrid layout: large stack + three small MPR slices (without 3D)
export const stackMprLayout: ViewportConfig[] = [
  {
    id: "STACK_MAIN",
    x: 0,
    y: 0,
    w: 7,
    h: 12,
    viewportType: Enums.ViewportType.STACK,
    orientation: Enums.OrientationAxis.AXIAL,
    toolGroup: defaultToolGroups.stackToolGroup.toolGroupId,
  },
  {
    id: "CT_SAGITTAL",
    x: 7,
    y: 0,
    w: 5,
    h: 4,
    viewportType: Enums.ViewportType.ORTHOGRAPHIC,
    orientation: Enums.OrientationAxis.SAGITTAL,
    toolGroup: defaultToolGroups.volumeToolGroup.toolGroupId,
  },
  {
    id: "CT_CORONAL",
    x: 7,
    y: 4,
    w: 5,
    h: 4,
    viewportType: Enums.ViewportType.ORTHOGRAPHIC,
    orientation: Enums.OrientationAxis.CORONAL,
    toolGroup: defaultToolGroups.volumeToolGroup.toolGroupId,
  },
  {
    id: "CT_AXIAL",
    x: 7,
    y: 8,
    w: 5,
    h: 4,
    viewportType: Enums.ViewportType.ORTHOGRAPHIC,
    orientation: Enums.OrientationAxis.AXIAL,
    toolGroup: defaultToolGroups.volumeToolGroup.toolGroupId,
  },
];
