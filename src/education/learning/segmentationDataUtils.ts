import { getDimensions } from "../testing/segmentation/segmentationUtils";

export { getDimensions };

export function clampInt(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Math.trunc(v)));
}

export async function inspectSegmentationData(data: ArrayLike<number>) {
  let hasNonZero = false;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  const chunk = 1_000_000;

  for (let i = 0; i < data.length; i += chunk) {
    const end = Math.min(data.length, i + chunk);
    for (let j = i; j < end; j++) {
      const value = Number(data[j] ?? 0);
      if (value !== 0) {
        hasNonZero = true;
      }
      if (value < min) min = value;
      if (value > max) max = value;
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  return { hasNonZero, min, max };
}