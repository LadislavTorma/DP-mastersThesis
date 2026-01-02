import { Enums } from "@cornerstonejs/core";
import { defaultToolGroups } from "../DCMviewer/DefaultToolGroups";
import type { ViewportConfig } from "../DCMviewer/ViewportLayoutTypes";

export const stackLayout: ViewportConfig[] = [
  {
    id: "stack",
    x: 0,
    y: 0,
    w: 12,
    h: 12,
    viewportType: Enums.ViewportType.STACK,
    orientation: Enums.OrientationAxis.AXIAL,
    toolGroup: defaultToolGroups.stackToolGroup.toolGroupId,
  },
];
