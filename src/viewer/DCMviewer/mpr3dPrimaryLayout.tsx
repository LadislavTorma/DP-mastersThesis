import { Enums } from "@cornerstonejs/core";
import { defaultToolGroups } from "./DefaultToolGroups";
import type { ViewportConfig } from "./ViewportLayoutTypes";

export const mpr3dPrimaryLayout: ViewportConfig[] = [
  {
    id: "VOLUME_3D",
    x: 0,
    y: 0,
    w: 8,
    h: 12,
    viewportType: Enums.ViewportType.VOLUME_3D,
    orientation: Enums.OrientationAxis.CORONAL,
    toolGroup: defaultToolGroups.volume3dToolGroup.toolGroupId,
    presetId: "CT-Bone",
  },
  {
    id: "CT_SAGITTAL",
    x: 8,
    y: 0,
    w: 4,
    h: 4,
    viewportType: Enums.ViewportType.ORTHOGRAPHIC,
    orientation: Enums.OrientationAxis.SAGITTAL,
    toolGroup: defaultToolGroups.volumeToolGroup.toolGroupId,
  },
  {
    id: "CT_CORONAL",
    x: 8,
    y: 4,
    w: 4,
    h: 4,
    viewportType: Enums.ViewportType.ORTHOGRAPHIC,
    orientation: Enums.OrientationAxis.CORONAL,
    toolGroup: defaultToolGroups.volumeToolGroup.toolGroupId,
  },
  {
    id: "CT_AXIAL",
    x: 8,
    y: 8,
    w: 4,
    h: 4,
    viewportType: Enums.ViewportType.ORTHOGRAPHIC,
    orientation: Enums.OrientationAxis.AXIAL,
    toolGroup: defaultToolGroups.volumeToolGroup.toolGroupId,
  },
];
