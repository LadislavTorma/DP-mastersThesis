import { Enums } from "@cornerstonejs/core";

export const ORIENTATION_COLORS: Record<"axial" | "sagittal" | "coronal", string> = {
  axial: "rgb(191,33,47)",
  sagittal: "rgb(0,111,60)",
  coronal: "rgb(38,75,150)",
};

export function normalizeOrientationKey(
  orientation: Enums.OrientationAxis | string | undefined,
  viewportId?: string
): keyof typeof ORIENTATION_COLORS | undefined {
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
}