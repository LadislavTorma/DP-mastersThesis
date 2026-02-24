export type SegmentationStats = {
  voxelCount: number;
  centroidMm: [number, number, number] | null;
};

export function getScalarData(volume: any): any | null {
  try {
    const vm = volume?.voxelManager;
    const d = vm?.getCompleteScalarDataArray?.() ?? vm?.getScalarData?.();
    if (d) return d;
  } catch {
    // ignore
  }

  try {
    const d = volume?.getScalarData?.();
    if (d) return d;
  } catch {
    // ignore
  }

  try {
    if (volume?.scalarData) return volume.scalarData;
  } catch {
    // ignore
  }

  try {
    const scalars = volume?.imageData?.getPointData?.()?.getScalars?.()?.getData?.();
    if (scalars) return scalars;
  } catch {
    // ignore
  }

  return null;
}

export function getDimensions(volume: any): [number, number, number] | null {
  try {
    const dims = volume?.dimensions;
    if (Array.isArray(dims) && dims.length >= 3) return [dims[0], dims[1], dims[2]];
  } catch {
    // ignore
  }

  try {
    const dims = volume?.voxelManager?.dimensions;
    if (Array.isArray(dims) && dims.length >= 3) return [dims[0], dims[1], dims[2]];
  } catch {
    // ignore
  }

  try {
    const d = volume?.imageData?.getDimensions?.();
    if (Array.isArray(d) && d.length >= 3) return [d[0], d[1], d[2]];
  } catch {
    // ignore
  }

  return null;
}

export function getSpacing(volume: any): [number, number, number] | null {
  try {
    const s = volume?.spacing;
    if (Array.isArray(s) && s.length >= 3) return [s[0], s[1], s[2]];
  } catch {
    // ignore
  }

  try {
    const s = volume?.imageData?.getSpacing?.();
    if (Array.isArray(s) && s.length >= 3) return [s[0], s[1], s[2]];
  } catch {
    // ignore
  }

  return null;
}

export function computeSegmentationStats(volume: any): SegmentationStats | null {
  const data = getScalarData(volume);
  const dims = getDimensions(volume);
  const spacing = getSpacing(volume) ?? [1, 1, 1];

  if (data && dims) {
    const [dimX, dimY] = dims;
    const slice = dimX * dimY;
    let count = 0;
    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;

    for (let idx = 0; idx < data.length; idx += 1) {
      if (data[idx] > 0) {
        count += 1;
        const z = Math.floor(idx / slice);
        const rem = idx - z * slice;
        const y = Math.floor(rem / dimX);
        const x = rem - y * dimX;
        sumX += x;
        sumY += y;
        sumZ += z;
      }
    }

    if (!count) {
      return { voxelCount: 0, centroidMm: null };
    }

    const cx = (sumX / count) * spacing[0];
    const cy = (sumY / count) * spacing[1];
    const cz = (sumZ / count) * spacing[2];

    return { voxelCount: count, centroidMm: [cx, cy, cz] };
  }

  const vm = volume?.voxelManager;
  const fallbackDims = dims ?? (Array.isArray(vm?.dimensions) ? vm.dimensions : null);
  if (!vm?.forEach || !fallbackDims) return null;

  const [dimX, dimY] = fallbackDims as [number, number, number];
  const slice = dimX * dimY;
  let count = 0;
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;

  vm.forEach(({ value, index, pointIJK }: { value: number; index: number; pointIJK?: number[] }) => {
    if (!value) return;
    count += 1;
    if (pointIJK && pointIJK.length >= 3) {
      sumX += pointIJK[0];
      sumY += pointIJK[1];
      sumZ += pointIJK[2];
      return;
    }
    if (typeof index !== "number") return;
    const z = Math.floor(index / slice);
    const rem = index - z * slice;
    const y = Math.floor(rem / dimX);
    const x = rem - y * dimX;
    sumX += x;
    sumY += y;
    sumZ += z;
  });

  if (!count) {
    return { voxelCount: 0, centroidMm: null };
  }

  const cx = (sumX / count) * spacing[0];
  const cy = (sumY / count) * spacing[1];
  const cz = (sumZ / count) * spacing[2];

  return { voxelCount: count, centroidMm: [cx, cy, cz] };
}

export function clearSegmentationData(volume: any): boolean {
  const data = getScalarData(volume);
  if (!data) return false;
  try {
    data.fill(0);
    return true;
  } catch {
    return false;
  }
}
