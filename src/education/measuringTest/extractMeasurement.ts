export type MeasurementCandidate = {
  toolKey: string;
  value: number;
  unit: "mm" | "deg" | "HU";
  viewportId?: string;
  viewportOrientation?: "AXIAL" | "SAGITTAL" | "CORONAL" | "UNKNOWN";
  annotationUID?: string;
  pointsWorld?: number[][];
};

function firstCachedStats(annotation: any): any | null {
  const cached = annotation?.data?.cachedStats;
  if (!cached || typeof cached !== "object") return null;
  const keys = Object.keys(cached);
  if (!keys.length) return null;
  return cached[keys[0]] ?? null;
}

function toWorldPoints(annotation: any): number[][] | undefined {
  const pts =
    annotation?.data?.handles?.points ??
    annotation?.data?.handles?.points ??
    annotation?.data?.handles?.points ??
    annotation?.data?.handles?.points;
  if (!Array.isArray(pts)) return undefined;

  const out: number[][] = [];
  for (const p of pts) {
    if (!p) continue;
    if (Array.isArray(p) && p.length >= 3) {
      out.push([Number(p[0]), Number(p[1]), Number(p[2])]);
      continue;
    }
    const x = (p as any).x ?? (p as any)[0];
    const y = (p as any).y ?? (p as any)[1];
    const z = (p as any).z ?? (p as any)[2];
    if ([x, y, z].every((v) => Number.isFinite(Number(v)))) {
      out.push([Number(x), Number(y), Number(z)]);
    }
  }

  return out.length ? out : undefined;
}

export function normalizeViewportOrientationFromId(viewportId?: string): MeasurementCandidate["viewportOrientation"] {
  if (!viewportId) return "UNKNOWN";
  const id = viewportId.toLowerCase();
  if (id.includes("axial")) return "AXIAL";
  if (id.includes("sagittal")) return "SAGITTAL";
  if (id.includes("coronal")) return "CORONAL";
  return "UNKNOWN";
}

function orientationFromNormal(normal?: number[] | { x?: number; y?: number; z?: number }) {
  if (!normal) return "UNKNOWN" as const;
  const nx = Array.isArray(normal) ? Number(normal[0]) : Number((normal as any).x);
  const ny = Array.isArray(normal) ? Number(normal[1]) : Number((normal as any).y);
  const nz = Array.isArray(normal) ? Number(normal[2]) : Number((normal as any).z);
  if (![nx, ny, nz].every((v) => Number.isFinite(v))) return "UNKNOWN" as const;

  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  const az = Math.abs(nz);

  if (az >= ax && az >= ay) return "AXIAL" as const;
  if (ax >= ay && ax >= az) return "SAGITTAL" as const;
  return "CORONAL" as const;
}

export function extractCandidate(
  detail: any,
  expectedToolKey?: string
): MeasurementCandidate | null {
  const annotation = detail?.annotation;
  const toolKey =
    detail?.toolName ??
    annotation?.metadata?.toolName ??
    annotation?.metadata?.toolName ??
    annotation?.metadata?.toolName;

  const finalToolKey = (toolKey || "").toString();
  if (!finalToolKey) return null;

  if (expectedToolKey && finalToolKey !== expectedToolKey) {
    // There is an active task, ignore other tools
    return null;
  }

  const stats = firstCachedStats(annotation);
  if (!stats) return null;

  const viewportId =
    (detail?.viewportId as string | undefined) ??
    (annotation?.metadata?.viewportId as string | undefined);

  const normal =
    annotation?.metadata?.viewPlaneNormal ??
    annotation?.metadata?.camera?.viewPlaneNormal ??
    annotation?.data?.viewPlaneNormal;
  const viewportOrientation = orientationFromNormal(normal);

  // Tool-specific heuristics
  if (finalToolKey === "Length") {
    const v = stats.length ?? stats.distance ?? stats.value;
    if (!Number.isFinite(Number(v))) return null;
    return {
      toolKey: "Length",
      value: Number(v),
      unit: "mm",
      viewportId,
      viewportOrientation,
      annotationUID: detail?.annotationUID ?? annotation?.annotationUID,
      pointsWorld: toWorldPoints(annotation),
    };
  }

  if (finalToolKey === "CobbAngle") {
    const v = stats.angle ?? stats.angleDegrees ?? stats.value;
    if (!Number.isFinite(Number(v))) return null;
    return {
      toolKey: "CobbAngle",
      value: Number(v),
      unit: "deg",
      viewportId,
      viewportOrientation,
      annotationUID: detail?.annotationUID ?? annotation?.annotationUID,
      pointsWorld: toWorldPoints(annotation),
    };
  }

  if (finalToolKey === "EllipticalROI" || finalToolKey === "RectangleROI") {
    const v = stats.mean ?? stats.meanStdDev?.mean ?? stats.value;
    if (!Number.isFinite(Number(v))) return null;
    return {
      toolKey: finalToolKey as any,
      value: Number(v),
      unit: "HU",
      viewportId,
      viewportOrientation,
      annotationUID: detail?.annotationUID ?? annotation?.annotationUID,
      pointsWorld: toWorldPoints(annotation),
    };
  }

  // fallback: ak je tam value
  if (Number.isFinite(Number(stats.value))) {
    return {
      toolKey: finalToolKey,
      value: Number(stats.value),
      unit: "mm",
      viewportId,
      viewportOrientation,
      annotationUID: detail?.annotationUID ?? annotation?.annotationUID,
      pointsWorld: toWorldPoints(annotation),
    };
  }

  return null;
}

export function pointsDistanceMm(a: number[], b: number[]): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function pointsMatchWithinTolerance(
  studentPts: number[][],
  refPts: number[][],
  tolMm: number
): boolean {
  if (studentPts.length < 2 || refPts.length < 2) return true;

  const s1 = studentPts[0];
  const s2 = studentPts[1];
  const r1 = refPts[0];
  const r2 = refPts[1];

  const direct = pointsDistanceMm(s1, r1) + pointsDistanceMm(s2, r2);
  const swapped = pointsDistanceMm(s1, r2) + pointsDistanceMm(s2, r1);
  const best = Math.min(direct, swapped);

  return best / 2 <= tolMm;
}
