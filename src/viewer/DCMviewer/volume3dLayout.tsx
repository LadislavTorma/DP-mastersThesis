import { Enums } from "@cornerstonejs/core";
import { defaultToolGroups } from "./DefaultToolGroups";
import type { ViewportConfig } from "./ViewportLayoutTypes";

// Čisté 3D (jeden veľký 3D viewport)
export const volume3dLayout: ViewportConfig[] = [
  {
    id: "VOLUME_3D",
    x: 0,
    y: 0,
    w: 12,
    h: 12,
    viewportType: Enums.ViewportType.VOLUME_3D,
    orientation: Enums.OrientationAxis.CORONAL,
    toolGroup: defaultToolGroups.volume3dToolGroup.toolGroupId,
    presetId: "CT-Bone",
  },
];
