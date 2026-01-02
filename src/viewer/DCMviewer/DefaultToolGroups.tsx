import type { ToolGroupInit } from "../DCMviewer/ToolTypes";
import {
  stackViewportTools,
  volume3dViewportTools,
  volumeViewportTools,
} from "./AinnotatorTools";

export interface DefaultToolGroups {
  volume3dToolGroup: ToolGroupInit;
  volumeToolGroup: ToolGroupInit;
  stackToolGroup: ToolGroupInit;
}

export const defaultToolGroups: DefaultToolGroups = {
  volume3dToolGroup: {
    toolGroupId: "3D_VOL_VIEWPORT_TOOLGROUP",
    tools: volume3dViewportTools,
  },
  volumeToolGroup: {
    toolGroupId: "VOL_VIEWPORT_TOOLGROUP",
    tools: volumeViewportTools,
  },
  stackToolGroup: {
    toolGroupId: "STACK_VIEWPORT_TOOLGROUP",
    tools: stackViewportTools,
  },
};
