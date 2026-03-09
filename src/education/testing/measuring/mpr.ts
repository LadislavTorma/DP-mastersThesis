import { Enums, getRenderingEngine } from "@cornerstonejs/core";

export type MprPlane = {
  viewportId: string;
  origin: number[] | null;
  normal: number[] | null;
};

export type ViewportCameraState = {
  viewportId: string;
  focalPoint: number[] | null;
  position: number[] | null;
  viewPlaneNormal: number[] | null;
  viewUp: number[] | null;
  parallelScale?: number | null;
};

const toVec = (v: any): number[] | null => {
  if (!v) return null;
  if (Array.isArray(v) && v.length >= 3) return [Number(v[0]), Number(v[1]), Number(v[2])];
  if (Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)) {
    return [Number(v.x), Number(v.y), Number(v.z)];
  }
  return null;
};

const normalize = (v: number[]): number[] => {
  const len = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  if (!len) return [0, 0, 0];
  return [v[0] / len, v[1] / len, v[2] / len];
};

export function readMprPlanes(
  renderingEngineId: string | undefined,
  viewports: any[]
): MprPlane[] | undefined {
  if (!renderingEngineId) return undefined;
  const re = getRenderingEngine(renderingEngineId);
  if (!re) return undefined;

  const planes: MprPlane[] = [];
  for (const vp of viewports ?? []) {
    const viewportId = (vp as any)?.id ?? (vp as any)?.viewportId;
    if (!viewportId) continue;
    if ((vp as any)?.viewportType === Enums.ViewportType.VOLUME_3D) continue;

    const viewport = re.getViewport(viewportId as string) as any;
    const camera = viewport?.getCamera?.() as any;

    const viewPlaneOrigin = toVec(camera?.viewPlaneOrigin);
    const focalPoint = toVec(camera?.focalPoint);
    const origin = viewPlaneOrigin ?? focalPoint;

    const viewPlaneNormal = toVec(camera?.viewPlaneNormal);
    const position = toVec(camera?.position);
    const normal =
      viewPlaneNormal ??
      (position && focalPoint
        ? normalize([focalPoint[0] - position[0], focalPoint[1] - position[1], focalPoint[2] - position[2]])
        : null);

    planes.push({ viewportId: String(viewportId), origin, normal });
  }

  return planes.length ? planes : undefined;
}

export function readViewportCameras(
  renderingEngineId: string | undefined,
  viewports: any[]
): ViewportCameraState[] | undefined {
  if (!renderingEngineId) return undefined;
  const re = getRenderingEngine(renderingEngineId);
  if (!re) return undefined;

  const cameras: ViewportCameraState[] = [];

  for (const vp of viewports ?? []) {
    const viewportId = (vp as any)?.id ?? (vp as any)?.viewportId;
    if (!viewportId) continue;

    const viewport = re.getViewport(String(viewportId)) as any;
    const camera = viewport?.getCamera?.();
    if (!camera) continue;

    cameras.push({
      viewportId: String(viewportId),
      focalPoint: toVec(camera?.focalPoint),
      position: toVec(camera?.position),
      viewPlaneNormal: toVec(camera?.viewPlaneNormal),
      viewUp: toVec(camera?.viewUp),
      parallelScale: Number.isFinite(camera?.parallelScale) ? Number(camera.parallelScale) : null,
    });
  }

  return cameras.length ? cameras : undefined;
}

export function applyMprPlanes(
  renderingEngineId: string | undefined,
  planes: MprPlane[] | undefined
): boolean {
  if (!renderingEngineId || !planes?.length) return false;
  const re = getRenderingEngine(renderingEngineId);
  if (!re) return false;

  const updatedViewportIds: string[] = [];

  for (const p of planes) {
    if (!p?.viewportId || !p.origin || !p.normal) continue;

    const viewport = re.getViewport(String(p.viewportId)) as any;
    if (!viewport?.getCamera || !viewport?.setCamera) continue;

    const camera = viewport.getCamera?.();
    const focalPoint = toVec(p.origin);
    const normalRaw = toVec(p.normal);
    if (!focalPoint || !normalRaw) continue;

    const normal = normalize(normalRaw);
    const position = toVec(camera?.position);
    const cameraFocal = toVec(camera?.focalPoint);

    const distance =
      position && cameraFocal
        ? Math.max(
            1,
            Math.sqrt(
              Math.pow(position[0] - cameraFocal[0], 2) +
                Math.pow(position[1] - cameraFocal[1], 2) +
                Math.pow(position[2] - cameraFocal[2], 2)
            )
          )
        : 500;

    const nextPositionA: [number, number, number] = [
      focalPoint[0] - normal[0] * distance,
      focalPoint[1] - normal[1] * distance,
      focalPoint[2] - normal[2] * distance,
    ];

    const nextPositionB: [number, number, number] = [
      focalPoint[0] + normal[0] * distance,
      focalPoint[1] + normal[1] * distance,
      focalPoint[2] + normal[2] * distance,
    ];

    const distanceTo = (a: number[], b: number[]) =>
      Math.sqrt(
        Math.pow(a[0] - b[0], 2) +
          Math.pow(a[1] - b[1], 2) +
          Math.pow(a[2] - b[2], 2)
      );

    const nextPosition: [number, number, number] =
      position &&
      distanceTo(position, nextPositionA) > distanceTo(position, nextPositionB)
        ? nextPositionB
        : nextPositionA;

    viewport.setCamera({
      focalPoint,
      viewPlaneNormal: normal,
      position: nextPosition,
      viewUp: camera?.viewUp,
    });
    viewport.render?.();
    updatedViewportIds.push(String(p.viewportId));
  }

  if (updatedViewportIds.length) {
    try {
      re.renderViewports(updatedViewportIds);
    } catch {
      // ignore
    }
    return true;
  }

  return false;
}

export function applyViewportCameras(
  renderingEngineId: string | undefined,
  cameras: ViewportCameraState[] | undefined
): boolean {
  if (!renderingEngineId || !cameras?.length) return false;
  const re = getRenderingEngine(renderingEngineId);
  if (!re) return false;

  const updatedViewportIds: string[] = [];

  for (const state of cameras) {
    if (!state?.viewportId) continue;

    const viewport = re.getViewport(String(state.viewportId)) as any;
    if (!viewport?.setCamera) continue;

    const nextCamera: Record<string, unknown> = {};
    const focalPoint = toVec(state.focalPoint);
    const position = toVec(state.position);
    const viewPlaneNormal = toVec(state.viewPlaneNormal);
    const viewUp = toVec(state.viewUp);

    if (focalPoint) nextCamera.focalPoint = focalPoint;
    if (position) nextCamera.position = position;
    if (viewPlaneNormal) nextCamera.viewPlaneNormal = normalize(viewPlaneNormal);
    if (viewUp) nextCamera.viewUp = normalize(viewUp);
    if (Number.isFinite(state.parallelScale)) nextCamera.parallelScale = Number(state.parallelScale);

    if (!Object.keys(nextCamera).length) continue;

    try {
      viewport.setCamera(nextCamera);
      viewport.render?.();
      updatedViewportIds.push(String(state.viewportId));
    } catch {
      // ignore broken viewport state and continue
    }
  }

  if (!updatedViewportIds.length) return false;

  try {
    re.renderViewports(updatedViewportIds);
  } catch {
    // ignore
  }

  return true;
}

export function formatPoint(pt?: number[] | null): string {
  if (!pt || pt.length < 3) return "n/a";
  return `[${pt[0].toFixed(2)}, ${pt[1].toFixed(2)}, ${pt[2].toFixed(2)}]`;
}

export function formatPoints(pts?: number[][]): string {
  if (!pts || !pts.length) return "n/a";
  return pts.map((p) => formatPoint(p)).join(" ");
}

export function originDiffMm(a?: number[] | null, b?: number[] | null): number | null {
  if (!a || !b || a.length < 3 || b.length < 3) return null;
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function normalDiffDeg(a?: number[] | null, b?: number[] | null): number | null {
  if (!a || !b || a.length < 3 || b.length < 3) return null;
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const magA = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
  const magB = Math.sqrt(b[0] * b[0] + b[1] * b[1] + b[2] * b[2]);
  if (!magA || !magB) return null;
  const cos = Math.min(1, Math.max(-1, dot / (magA * magB)));
  return (Math.acos(cos) * 180) / Math.PI;
}
