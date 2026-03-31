import { getRenderingEngine } from "@cornerstonejs/core";
import { scrollVolume } from "@cornerstonejs/core/utilities/scroll";

type MprLineState = {
  mprKey: string;
  lineKey: string;
  start: number[];
  end: number[];
  angleDeg: number;
};

export type Vec3 = [number, number, number];

export type ViewportCameraState = {
  parallelScale?: number;
  focalPoint?: Vec3;
  position?: Vec3;
};

export type ViewportVoiRange = {
  lower: number;
  upper: number;
};

export type ViewportPropertiesState = {
  voiRange?: ViewportVoiRange;
  invert?: boolean;
  rotation?: number;
  slabThickness?: number;
};

export type ViewportViewState = {
  viewportId: string;
  imageIndex: number | null;
  camera: ViewportCameraState;
  properties: ViewportPropertiesState;
};

export type MultiViewportViewState = Record<string, ViewportViewState>;

type MprPlaneState = {
  viewportId: string;
  origin: number[] | null;
  normal: number[] | null;
};

type PreviewRunOptions = {
  renderingEngineId?: string;
  from: MultiViewportViewState;
  to: MultiViewportViewState;
  sequenceViewportIds?: string[];
  studentMprLines?: MprLineState[];
  referenceMprLines?: MprLineState[];
  getCurrentMprLines?: () => MprLineState[] | undefined;
  applyExpectedMprLines?: (lines: MprLineState[]) => boolean;
  referenceMprPlanes?: MprPlaneState[];
  mprOriginToleranceMm?: number;
  mprNormalToleranceDeg?: number;
  loops?: number;
  transitionMs?: number;
  holdMs?: number;
  onShowReferenceLayer?: (visible: boolean) => void;
  onStop?: () => void;
};

type ActiveRun = {
  aborted: boolean;
  rafId: number | null;
  timeouts: number[];
  cleanupInputGuards: (() => void) | null;
  running: boolean;
  restoreRenderingEngineId?: string;
  restoreState?: MultiViewportViewState;
  onShowReferenceLayer?: (visible: boolean) => void;
  onStop?: () => void;
};

export type ReferencePreviewController = {
  start: (options: PreviewRunOptions) => void;
  stop: () => void;
  isRunning: () => boolean;
};

const toVec3 = (value: unknown): Vec3 | undefined => {
  if (!Array.isArray(value) || value.length < 3) return undefined;
  const x = Number(value[0]);
  const y = Number(value[1]);
  const z = Number(value[2]);
  if (![x, y, z].every(Number.isFinite)) return undefined;
  return [x, y, z];
};

const sanitizeVoiRange = (voiRange: unknown): ViewportVoiRange | undefined => {
  if (!voiRange || typeof voiRange !== "object") return undefined;
  const lower = Number((voiRange as any).lower);
  const upper = Number((voiRange as any).upper);
  if (!Number.isFinite(lower) || !Number.isFinite(upper)) return undefined;
  return { lower, upper };
};

export const sanitizeViewportProperties = (properties: unknown): ViewportPropertiesState => {
  if (!properties || typeof properties !== "object") return {};
  const data = properties as any;
  const out: ViewportPropertiesState = {};
  const voiRange = sanitizeVoiRange(data.voiRange);
  if (voiRange) out.voiRange = voiRange;
  if (typeof data.invert === "boolean") out.invert = data.invert;
  if (Number.isFinite(data.rotation)) out.rotation = Number(data.rotation);
  if (Number.isFinite(data.slabThickness)) out.slabThickness = Number(data.slabThickness);
  return out;
};

export function captureViewportViewState(viewportId: string, renderingEngineId?: string): ViewportViewState | null {
  if (!renderingEngineId) return null;
  const renderingEngine = getRenderingEngine(renderingEngineId);
  if (!renderingEngine) return null;

  const viewport: any = renderingEngine.getViewport(viewportId);
  if (!viewport) return null;

  const imageIndexRaw = viewport.getCurrentImageIdIndex?.();
  const imageIndex = typeof imageIndexRaw === "number" && Number.isFinite(imageIndexRaw) ? imageIndexRaw : null;

  const camera = viewport.getCamera?.() ?? {};
  const outCamera: ViewportCameraState = {
    parallelScale: Number.isFinite(camera?.parallelScale) ? Number(camera.parallelScale) : undefined,
    focalPoint: toVec3(camera?.focalPoint),
    position: toVec3(camera?.position),
  };

  const properties = sanitizeViewportProperties(viewport.getProperties?.() ?? {});

  return {
    viewportId,
    imageIndex,
    camera: outCamera,
    properties,
  };
}

export function captureViewStates(
  renderingEngineId: string | undefined,
  viewportIds: string[]
): MultiViewportViewState {
  const out: MultiViewportViewState = {};
  if (!renderingEngineId) return out;

  for (const viewportId of viewportIds) {
    const state = captureViewportViewState(viewportId, renderingEngineId);
    if (state) out[viewportId] = state;
  }

  return out;
}

const setViewportImageIndex = (viewport: any, targetIndex: number) => {
  const currentIndex = viewport.getCurrentImageIdIndex?.();
  if (typeof currentIndex !== "number") return;
  if (targetIndex === currentIndex) return;

  if (typeof viewport.setImageIdIndex === "function") {
    viewport.setImageIdIndex(targetIndex);
    return;
  }

  if (typeof viewport.getImageIds === "function") {
    const imageIds = viewport.getImageIds();
    if (Array.isArray(imageIds) && imageIds.length && typeof viewport.setStack === "function") {
      viewport.setStack(imageIds, targetIndex);
      return;
    }
  }

  const actorEntry = Array.isArray(viewport.getActors?.()) ? viewport.getActors()[0] : undefined;
  const volumeId =
    viewport.getVolumeId?.() ??
    actorEntry?.uid ??
    actorEntry?.actorUID ??
    actorEntry?.referencedId ??
    viewport?.uid;
  const delta = targetIndex - currentIndex;
  if (Number.isFinite(delta) && delta !== 0) {
    try {
      scrollVolume(viewport, volumeId, delta, false);
    } catch {
      // ignore
    }
  }
};

const applyCamera = (viewport: any, camera: ViewportCameraState) => {
  const payload: Record<string, unknown> = {};
  if (Number.isFinite(camera.parallelScale)) payload.parallelScale = camera.parallelScale;
  if (camera.focalPoint) payload.focalPoint = camera.focalPoint;
  if (camera.position) payload.position = camera.position;
  if (Object.keys(payload).length) viewport.setCamera?.(payload);
};

const applyCameraAngleOnly = (viewport: any, camera: ViewportCameraState) => {
  const payload: Record<string, unknown> = {};
  if (Number.isFinite(camera.parallelScale)) payload.parallelScale = camera.parallelScale;
  if (camera.position) payload.position = camera.position;
  if (Object.keys(payload).length) viewport.setCamera?.(payload);
};

const applyViewStateNow = (
  renderingEngineId: string,
  state: MultiViewportViewState,
  options?: { applyImageIndex?: boolean; cameraMode?: "full" | "angleOnly" }
) => {
  const applyImageIndex = options?.applyImageIndex ?? true;
  const cameraMode = options?.cameraMode ?? "full";
  const renderingEngine = getRenderingEngine(renderingEngineId);
  if (!renderingEngine) return;

  for (const viewportState of Object.values(state)) {
    const viewport: any = renderingEngine.getViewport(viewportState.viewportId);
    if (!viewport) continue;

    viewport.setProperties?.(viewportState.properties);
    if (applyImageIndex && typeof viewportState.imageIndex === "number") {
      setViewportImageIndex(viewport, viewportState.imageIndex);
    }
    if (cameraMode === "angleOnly") {
      applyCameraAngleOnly(viewport, viewportState.camera);
    } else {
      applyCamera(viewport, viewportState.camera);
    }
    viewport.render?.();
  }
};

const pickViewStates = (
  state: MultiViewportViewState,
  viewportIds: string[]
): MultiViewportViewState => {
  const out: MultiViewportViewState = {};
  for (const viewportId of viewportIds) {
    if (state[viewportId]) out[viewportId] = state[viewportId];
  }
  return out;
};

const settleReferenceState = (
  renderingEngineId: string,
  target: MultiViewportViewState,
  orderedViewportIds: string[],
  passes = 3
) => {
  const ids = orderedViewportIds.length ? orderedViewportIds : Object.keys(target);
  if (!ids.length) return;

  // 1) First align orientation/angles without touching the slice index.
  for (let pass = 0; pass < passes; pass += 1) {
    for (const viewportId of ids) {
      applyViewStateNow(renderingEngineId, pickViewStates(target, [viewportId]), {
        applyImageIndex: false,
        cameraMode: "angleOnly",
      });
    }
  }

  // 2) Then align origin/slice and full camera state.
  for (let pass = 0; pass < passes; pass += 1) {
    for (const viewportId of ids) {
      applyViewStateNow(renderingEngineId, pickViewStates(target, [viewportId]), {
        applyImageIndex: true,
        cameraMode: "full",
      });
    }
  }

  applyViewStateNow(renderingEngineId, target, { applyImageIndex: true, cameraMode: "full" });
};

const normalize = (v?: number[] | null): number[] | null => {
  if (!v || v.length < 3) return null;
  const len = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  if (!len) return null;
  return [v[0] / len, v[1] / len, v[2] / len];
};

const originDiffMm = (a?: number[] | null, b?: number[] | null): number | null => {
  if (!a || !b || a.length < 3 || b.length < 3) return null;
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
};

const normalDiffDeg = (a?: number[] | null, b?: number[] | null): number | null => {
  const nA = normalize(a);
  const nB = normalize(b);
  if (!nA || !nB) return null;
  const dot = nA[0] * nB[0] + nA[1] * nB[1] + nA[2] * nB[2];
  const cos = Math.min(1, Math.max(-1, dot));
  return (Math.acos(cos) * 180) / Math.PI;
};

const exactVec3 = (a?: number[] | null, b?: number[] | null): boolean => {
  if (a == null || b == null) return a == null && b == null;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length < 3 || b.length < 3) return false;
  return Object.is(a[0], b[0]) && Object.is(a[1], b[1]) && Object.is(a[2], b[2]);
};

const readCurrentMprPlanes = (
  renderingEngineId: string,
  viewportIds: string[]
): Map<string, { origin: number[] | null; normal: number[] | null }> => {
  const out = new Map<string, { origin: number[] | null; normal: number[] | null }>();
  const renderingEngine = getRenderingEngine(renderingEngineId);
  if (!renderingEngine) return out;

  for (const viewportId of viewportIds) {
    const viewport: any = renderingEngine.getViewport(viewportId);
    const camera = viewport?.getCamera?.();
    const viewPlaneOrigin = Array.isArray(camera?.viewPlaneOrigin) ? camera.viewPlaneOrigin : null;
    const focalPoint = Array.isArray(camera?.focalPoint) ? camera.focalPoint : null;
    const viewPlaneNormal = Array.isArray(camera?.viewPlaneNormal) ? camera.viewPlaneNormal : null;
    const position = Array.isArray(camera?.position) ? camera.position : null;

    const origin = viewPlaneOrigin ?? focalPoint ?? null;
    const normal =
      viewPlaneNormal ??
      (position && focalPoint
        ? normalize([
            focalPoint[0] - position[0],
            focalPoint[1] - position[1],
            focalPoint[2] - position[2],
          ])
        : null);

    out.set(viewportId, { origin, normal: normal ?? null });
  }

  return out;
};

const enforceMprReferenceAtHold = (
  renderingEngineId: string,
  targetState: MultiViewportViewState,
  orderedViewportIds: string[],
  referenceMprPlanes?: MprPlaneState[],
  originTolMm = 0,
  normalTolDeg = 0
) => {
  if (!referenceMprPlanes?.length) return;
  const refViewportIds = referenceMprPlanes.map((plane) => plane.viewportId);
  const checkViewportIds = refViewportIds.length ? refViewportIds : orderedViewportIds;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = readCurrentMprPlanes(renderingEngineId, checkViewportIds);
    let outOfTolerance = false;

    for (const refPlane of referenceMprPlanes) {
      const cur = current.get(refPlane.viewportId);
      if (!cur) {
        outOfTolerance = true;
        break;
      }

      const oDiff = originDiffMm(refPlane.origin, cur.origin);
      const nDiff = normalDiffDeg(refPlane.normal, cur.normal);

      if ((oDiff !== null && oDiff > originTolMm) || (nDiff !== null && nDiff > normalTolDeg)) {
        outOfTolerance = true;
        break;
      }
    }

    if (!outOfTolerance) return;

    settleReferenceState(renderingEngineId, targetState, orderedViewportIds, 2);
  }
};

const waitNextFrame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });

const linesKey = (line: MprLineState) => `${line.mprKey}:${line.lineKey}`;

const linesExactMatch = (expected: MprLineState[] | undefined, current: MprLineState[] | undefined): boolean => {
  if (!expected || !current) return false;
  const currentMap = new Map(current.map((line) => [linesKey(line), line]));
  for (const exp of expected) {
    const cur = currentMap.get(linesKey(exp));
    if (!cur) return false;
    if (!exactVec3(exp.start, cur.start)) return false;
    if (!exactVec3(exp.end, cur.end)) return false;
    if (!Object.is(exp.angleDeg, cur.angleDeg)) return false;
  }
  return true;
};

const logMprLineComparison = (
  stage: string,
  attempt: number,
  expected: MprLineState[] | undefined,
  current: MprLineState[] | undefined
) => {
  if (!expected?.length) {
    console.warn(`[ReferencePreview][${stage}] attempt=${attempt} missing expected MPR lines`);
    return;
  }
  if (!current?.length) {
    console.warn(`[ReferencePreview][${stage}] attempt=${attempt} missing current MPR lines`);
    return;
  }

  const currentMap = new Map(current.map((line) => [linesKey(line), line]));
  const rows = expected.map((exp) => {
    const key = linesKey(exp);
    const cur = currentMap.get(key);
    return {
      key,
      startExpected: exp.start,
      startCurrent: cur?.start ?? null,
      startMatch: cur ? exactVec3(exp.start, cur.start) : false,
      endExpected: exp.end,
      endCurrent: cur?.end ?? null,
      endMatch: cur ? exactVec3(exp.end, cur.end) : false,
      angleExpected: exp.angleDeg,
      angleCurrent: cur?.angleDeg ?? null,
      angleMatch: cur ? Object.is(exp.angleDeg, cur.angleDeg) : false,
    };
  });

  console.groupCollapsed(`[ReferencePreview][${stage}] attempt=${attempt}`);
  console.table(rows);
  console.groupEnd();
};

const enforceExactMprLines = async (
  renderingEngineId: string,
  targetState: MultiViewportViewState,
  orderedViewportIds: string[],
  expectedLines?: MprLineState[],
  getCurrentMprLines?: () => MprLineState[] | undefined,
  applyExpectedMprLines?: (lines: MprLineState[]) => boolean,
  stage = "CHECK",
  maxAttempts = 100
) => {
  if (!expectedLines?.length || !getCurrentMprLines) return false;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const current = getCurrentMprLines();
    logMprLineComparison(stage, attempt + 1, expectedLines, current);
    if (linesExactMatch(expectedLines, current)) {
      console.info(`[ReferencePreview][${stage}] exact match OK at attempt=${attempt + 1}`);
      return true;
    }
    console.warn(`[ReferencePreview][${stage}] mismatch, applying correction pass attempt=${attempt + 1}`);
    applyExpectedMprLines?.(expectedLines);
    settleReferenceState(renderingEngineId, targetState, orderedViewportIds, 2);
    await waitNextFrame();
  }
  console.error(`[ReferencePreview][${stage}] still not exact after ${maxAttempts} correction attempts`);
  return false;
};

const lerp = (from: number, to: number, t: number) => from + (to - from) * t;

const lerpVec = (from?: Vec3, to?: Vec3, t?: number): Vec3 | undefined => {
  if (!from || !to || typeof t !== "number") return to ?? from;
  return [
    lerp(from[0], to[0], t),
    lerp(from[1], to[1], t),
    lerp(from[2], to[2], t),
  ];
};

const commonViewportIds = (from: MultiViewportViewState, to: MultiViewportViewState) => {
  const toIds = new Set(Object.keys(to));
  return Object.keys(from).filter((id) => toIds.has(id));
};

const installInputGuards = (
  renderingEngineId: string,
  viewportIds: string[],
  onAbort: () => void
): (() => void) => {
  const renderingEngine = getRenderingEngine(renderingEngineId);
  const targets: EventTarget[] = [];

  for (const viewportId of viewportIds) {
    const viewport: any = renderingEngine?.getViewport(viewportId);
    const element = viewport?.element as HTMLElement | undefined;
    if (element) targets.push(element);
  }
  targets.push(window);

  const handler = (evt: Event) => {
    evt.preventDefault?.();
    evt.stopPropagation?.();
    (evt as any).stopImmediatePropagation?.();
    onAbort();
  };

  const guardedEvents = ["wheel", "pointerdown", "touchstart"];
  guardedEvents.forEach((eventName) => {
    targets.forEach((target) => {
      target.addEventListener(eventName, handler, { capture: true, passive: false });
    });
  });

  window.addEventListener("keydown", handler, true);

  return () => {
    guardedEvents.forEach((eventName) => {
      targets.forEach((target) => {
        target.removeEventListener(eventName, handler, true);
      });
    });
    window.removeEventListener("keydown", handler, true);
  };
};

export function createReferencePreviewController(): ReferencePreviewController {
  const activeRun: ActiveRun = {
    aborted: false,
    rafId: null,
    timeouts: [],
    cleanupInputGuards: null,
    running: false,
    restoreRenderingEngineId: undefined,
    restoreState: undefined,
    onShowReferenceLayer: undefined,
    onStop: undefined,
  };

  const cleanup = () => {
    if (activeRun.rafId !== null) {
      cancelAnimationFrame(activeRun.rafId);
      activeRun.rafId = null;
    }
    activeRun.timeouts.forEach((id) => window.clearTimeout(id));
    activeRun.timeouts = [];
    activeRun.cleanupInputGuards?.();
    activeRun.cleanupInputGuards = null;
    activeRun.running = false;
    activeRun.restoreRenderingEngineId = undefined;
    activeRun.restoreState = undefined;
    activeRun.onShowReferenceLayer = undefined;
    activeRun.onStop = undefined;
  };

  const restoreStudentState = () => {
    if (!activeRun.restoreRenderingEngineId || !activeRun.restoreState) return;
    applyViewStateNow(activeRun.restoreRenderingEngineId, activeRun.restoreState);
  };

  const notifyStop = () => {
    activeRun.onShowReferenceLayer?.(false);
    activeRun.onStop?.();
  };

  const stop = () => {
    activeRun.aborted = true;
    restoreStudentState();
    notifyStop();
    cleanup();
  };

  const waitMs = (ms: number) => {
    return new Promise<void>((resolve) => {
      const id = window.setTimeout(resolve, ms);
      activeRun.timeouts.push(id);
    });
  };

  const animateBetweenStates = async (
    renderingEngineId: string,
    from: MultiViewportViewState,
    to: MultiViewportViewState,
    transitionMs: number
  ) => {
    const renderingEngine = getRenderingEngine(renderingEngineId);
    if (!renderingEngine) return;

    const viewportIds = commonViewportIds(from, to);
    const lastImageIndexByViewport = new Map<string, number | null>();

    viewportIds.forEach((viewportId) => {
      const viewport: any = renderingEngine.getViewport(viewportId);
      const targetProps = to[viewportId]?.properties;
      if (viewport && targetProps) {
        viewport.setProperties?.(targetProps);
      }
      lastImageIndexByViewport.set(viewportId, null);
    });

    await new Promise<void>((resolve) => {
      const startTime = performance.now();

      const tick = (now: number) => {
        if (activeRun.aborted) {
          resolve();
          return;
        }

        const elapsed = now - startTime;
        const t = Math.max(0, Math.min(1, elapsed / transitionMs));

        for (const viewportId of viewportIds) {
          const viewport: any = renderingEngine.getViewport(viewportId);
          if (!viewport) continue;

          const fromState = from[viewportId];
          const toState = to[viewportId];
          if (!fromState || !toState) continue;

          if (typeof fromState.imageIndex === "number" && typeof toState.imageIndex === "number") {
            const index = Math.round(lerp(fromState.imageIndex, toState.imageIndex, t));
            const previousIndex = lastImageIndexByViewport.get(viewportId);
            if (index !== previousIndex) {
              setViewportImageIndex(viewport, index);
              lastImageIndexByViewport.set(viewportId, index);
            }
          }

          const camera: ViewportCameraState = {
            parallelScale:
              Number.isFinite(fromState.camera.parallelScale) && Number.isFinite(toState.camera.parallelScale)
                ? lerp(fromState.camera.parallelScale as number, toState.camera.parallelScale as number, t)
                : (toState.camera.parallelScale ?? fromState.camera.parallelScale),
            focalPoint: lerpVec(fromState.camera.focalPoint, toState.camera.focalPoint, t),
            position: lerpVec(fromState.camera.position, toState.camera.position, t),
          };
          applyCamera(viewport, camera);
          viewport.render?.();
        }

        if (t >= 1) {
          resolve();
          return;
        }

        activeRun.rafId = requestAnimationFrame(tick);
      };

      activeRun.rafId = requestAnimationFrame(tick);
    });
  };

  const start = (options: PreviewRunOptions) => {
    const {
      renderingEngineId,
      from,
      to,
      sequenceViewportIds,
      studentMprLines,
      referenceMprLines,
      getCurrentMprLines,
      applyExpectedMprLines,
      referenceMprPlanes,
      mprOriginToleranceMm = 0,
      mprNormalToleranceDeg = 0,
      loops = 2,
      transitionMs = 5000,
      holdMs = 5000,
      onShowReferenceLayer,
      onStop,
    } = options;

    if (!renderingEngineId) return;
    if (!Object.keys(from).length || !Object.keys(to).length) return;

    stop();

    activeRun.aborted = false;
    activeRun.running = true;
    activeRun.restoreRenderingEngineId = renderingEngineId;
    activeRun.restoreState = from;
    activeRun.onShowReferenceLayer = onShowReferenceLayer;
    activeRun.onStop = onStop;

    const viewportIds = commonViewportIds(from, to);
    activeRun.cleanupInputGuards = installInputGuards(renderingEngineId, viewportIds, () => {
      if (activeRun.aborted) return;
      stop();
    });

    void (async () => {
      onShowReferenceLayer?.(true);

      const orderedViewportIds = (
        sequenceViewportIds?.length
          ? sequenceViewportIds.filter((viewportId) => viewportIds.includes(viewportId))
          : viewportIds
      ).filter((value, index, arr) => arr.indexOf(value) === index);

      settleReferenceState(renderingEngineId, from, orderedViewportIds, 2);
      await enforceExactMprLines(
        renderingEngineId,
        from,
        orderedViewportIds,
        studentMprLines,
        getCurrentMprLines,
        applyExpectedMprLines,
        "START_STUDENT",
        100
      );

      try {
        for (let index = 0; index < loops; index += 1) {
          console.info(`[ReferencePreview] loop ${index + 1}/${loops} starting`);
          if (activeRun.aborted) return;

          if (orderedViewportIds.length <= 1) {
            await animateBetweenStates(renderingEngineId, from, to, transitionMs);
            settleReferenceState(renderingEngineId, to, orderedViewportIds, 2);
          } else {
            const perViewportMs = Math.max(400, Math.floor(transitionMs / orderedViewportIds.length));
            let phaseFrom: MultiViewportViewState = { ...from };

            for (const viewportId of orderedViewportIds) {
              if (activeRun.aborted) return;
              const targetState = to[viewportId];
              if (!targetState) continue;

              const phaseTo: MultiViewportViewState = {
                ...phaseFrom,
                [viewportId]: targetState,
              };

              await animateBetweenStates(renderingEngineId, phaseFrom, phaseTo, perViewportMs);
              phaseFrom = phaseTo;
            }

            settleReferenceState(renderingEngineId, to, orderedViewportIds, 3);
          }

          enforceMprReferenceAtHold(
            renderingEngineId,
            to,
            orderedViewportIds,
            referenceMprPlanes,
            mprOriginToleranceMm,
            mprNormalToleranceDeg
          );

          await enforceExactMprLines(
            renderingEngineId,
            to,
            orderedViewportIds,
            referenceMprLines,
            getCurrentMprLines,
            applyExpectedMprLines,
            "HOLD_REFERENCE",
            100
          );

          if (activeRun.aborted) return;
          await waitMs(holdMs);
          if (activeRun.aborted) return;
          applyViewStateNow(renderingEngineId, from);

          await enforceExactMprLines(
            renderingEngineId,
            from,
            orderedViewportIds,
            studentMprLines,
            getCurrentMprLines,
            applyExpectedMprLines,
            "CUT_BACK_STUDENT",
            100
          );
        }
      } finally {
        restoreStudentState();
        onShowReferenceLayer?.(false);
        cleanup();
      }
    })();
  };

  return {
    start,
    stop,
    isRunning: () => activeRun.running,
  };
}
