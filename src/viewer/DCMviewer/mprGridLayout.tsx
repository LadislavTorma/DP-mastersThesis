import { Enums } from "@cornerstonejs/core";
import { defaultToolGroups } from "../DCMviewer/DefaultToolGroups";
import type { ViewportConfig } from "../DCMviewer/ViewportLayoutTypes";

export const mprGridLayout: ViewportConfig[] = [
  {
    id: "CT_AXIAL",
    x: 0,
    y: 0,
    w: 6,
    h: 6,
    viewportType: Enums.ViewportType.ORTHOGRAPHIC,
    orientation: Enums.OrientationAxis.AXIAL,
    toolGroup: defaultToolGroups.volumeToolGroup.toolGroupId,
  },
  {
    id: "CT_SAGITTAL",
    x: 6,
    y: 0,
    w: 6,
    h: 6,
    viewportType: Enums.ViewportType.ORTHOGRAPHIC,
    orientation: Enums.OrientationAxis.SAGITTAL,
    toolGroup: defaultToolGroups.volumeToolGroup.toolGroupId,
  },
  {
    id: "CT_CORONAL",
    x: 0,
    y: 6,
    w: 6,
    h: 6,
    viewportType: Enums.ViewportType.ORTHOGRAPHIC,
    orientation: Enums.OrientationAxis.CORONAL,
    toolGroup: defaultToolGroups.volumeToolGroup.toolGroupId,
  },
  {
    id: "VOLUME_3D",
    x: 6,
    y: 6,
    w: 6,
    h: 6,
    viewportType: Enums.ViewportType.VOLUME_3D,
    orientation: Enums.OrientationAxis.CORONAL,
    toolGroup: defaultToolGroups.volume3dToolGroup.toolGroupId,
    presetId: "CT-Bone",
  },
];
