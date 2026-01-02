import { Enums } from "@cornerstonejs/core";

export interface ViewportConfig {
  id: string;
  x: number; // 0-based column index
  y: number; // 0-based row index
  w: number; // number of columns to span
  h: number; // number of rows to span
  viewportType: Enums.ViewportType;
  orientation: Enums.OrientationAxis;
  toolGroup: string;
  presetId?: string;
}
