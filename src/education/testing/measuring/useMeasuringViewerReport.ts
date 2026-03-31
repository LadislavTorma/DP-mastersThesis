import { useCallback, useState } from "react";
import { getRenderingEngine } from "@cornerstonejs/core";
import * as csTools from "@cornerstonejs/tools";

import type { ReferenceEntry } from "../../measuringTest/measuringTestStorage";
import type { MeasuringSubmittedCandidate, StepResult } from "./useMeasuringSession";
import {
  applyMprPlanes,
  applyViewportCameras,
  formatPoint,
  formatPoints,
  normalDiffDeg,
  originDiffMm,
  readMprPlanes,
  readViewportCameras,
  type ViewportCameraState,
} from "./mpr";
import { buildMeasuringImprovementHints } from "./measuringPdfReport";
import { jsPDF } from "jspdf";
import { renderMprPdfReport } from "../mpr/mprPdfReport";

const reportViewportOrder = [
  { viewportId: "CT_AXIAL", label: "Axial" },
  { viewportId: "CT_SAGITTAL", label: "Sagittal" },
  { viewportId: "CT_CORONAL", label: "Coronal" },
  { viewportId: "VOLUME_3D", label: "3D" },
] as const;

type CapturedViewportSnapshot = {
  viewportId: string;
  label: string;
  canvas: HTMLCanvasElement;
  dataUrl: string;
  width: number;
  height: number;
};

type SnapshotBundle = {
  composite?: {
    dataUrl: string;
    width: number;
    height: number;
  };
  viewports: CapturedViewportSnapshot[];
};

type MeasuringReportAssets = {
  yourCompositeUrl?: string;
  referenceCompositeUrl?: string;
  viewportPairs: Array<{
    viewportId: string;
    label: string;
    yourSolutionUrl?: string;
    referenceSolutionUrl?: string;
  }>;
};

type UseMeasuringViewerReportParams = {
  fallbackRenderingEngineId: string;
  viewports: unknown[];
  toolGroupId: string;
  testId: string;
  activeCaseId: string;
  activeCaseTitle: string;
  activeTaskId: string;
  activeTaskTitle: string;
  activeTaskUnit: string;
  activeTaskTolerance: number;
  stepResult: StepResult;
  refForActive?: ReferenceEntry;
  submittedCandidate: MeasuringSubmittedCandidate | null;
  effectiveLocationToleranceMm?: number;
};

function distance3(a?: number[] | null, b?: number[] | null) {
  if (!a || !b || a.length < 3 || b.length < 3) return null;
  return Math.sqrt(
    Math.pow(Number(a[0]) - Number(b[0]), 2) +
      Math.pow(Number(a[1]) - Number(b[1]), 2) +
      Math.pow(Number(a[2]) - Number(b[2]), 2)
  );
}

function avgPointDistance(studentPts?: number[][], refPts?: number[][]) {
  if (!studentPts?.length || !refPts?.length || studentPts.length !== refPts.length) return null;
  const sum = studentPts.reduce((acc, point, index) => acc + (distance3(point, refPts[index]) ?? 0), 0);
  return sum / studentPts.length;
}

export function useMeasuringViewerReport({
  fallbackRenderingEngineId,
  viewports,
  toolGroupId,
  testId,
  activeCaseId,
  activeCaseTitle,
  activeTaskId,
  activeTaskTitle,
  activeTaskUnit,
  activeTaskTolerance,
  stepResult,
  refForActive,
  submittedCandidate,
  effectiveLocationToleranceMm,
}: UseMeasuringViewerReportParams) {
  const [renderingEngineId, setRenderingEngineId] = useState<string | undefined>(undefined);
  const [activeViewportId, setActiveViewportId] = useState<string | undefined>(undefined);
  const [resultScreenshots, setResultScreenshots] = useState<{
    yourSolutionUrl?: string;
    referenceSolutionUrl?: string;
  } | null>(null);
  const [referencePreviewRestoreState, setReferencePreviewRestoreState] = useState<
    Pick<ReferenceEntry, "viewportCameras" | "mprPlanes"> | null
  >(null);
  const [isShowingReferencePreview, setIsShowingReferencePreview] = useState(false);
  const [isReferencePreviewAnimating, setIsReferencePreviewAnimating] = useState(false);
  const [animationDurationMs, setAnimationDurationMs] = useState<number>(40000);

  const getMprPlanes = useCallback(() => readMprPlanes(renderingEngineId, viewports as any), [renderingEngineId, viewports]);
  const getViewportCameras = useCallback(() => readViewportCameras(renderingEngineId, viewports as any), [renderingEngineId, viewports]);

  const drawSvgToCanvas = async (
    ctx: CanvasRenderingContext2D,
    svg: SVGSVGElement,
    width: number,
    height: number
  ) => {
    try {
      const clone = svg.cloneNode(true) as SVGSVGElement;
      clone.setAttribute("width", String(width));
      clone.setAttribute("height", String(height));
      if (!clone.getAttribute("viewBox")) {
        clone.setAttribute("viewBox", `0 0 ${width} ${height}`);
      }
      const data = new XMLSerializer().serializeToString(clone);
      const blob = new Blob([data], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => {
          ctx.drawImage(img, 0, 0, width, height);
          URL.revokeObjectURL(url);
          resolve();
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          resolve();
        };
        img.src = url;
      });
    } catch {
      // ignore
    }
  };

  const drawMeasurementOverlay = useCallback((ctx: CanvasRenderingContext2D, viewport: any, pointsWorld: number[][] | undefined, color: string) => {
    if (!pointsWorld?.length || !viewport?.worldToCanvas) return;
    const pointsCanvas = pointsWorld
      .map((p) => viewport.worldToCanvas(p))
      .filter((p: any) => Array.isArray(p) && p.length >= 2);
    if (pointsCanvas.length < 2) return;

    ctx.save();
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(pointsCanvas[0][0], pointsCanvas[0][1]);
    for (let i = 1; i < pointsCanvas.length; i += 1) ctx.lineTo(pointsCanvas[i][0], pointsCanvas[i][1]);
    if (pointsCanvas.length > 2) ctx.closePath();
    ctx.stroke();
    for (const point of pointsCanvas) {
      ctx.beginPath();
      ctx.arc(point[0], point[1], 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }, []);

  const captureViewportCanvas = useCallback(async (viewportId: string, overlay?: { pointsWorld?: number[][]; color: string; targetViewportId?: string }) => {
    try {
      const engine = getRenderingEngine(renderingEngineId ?? fallbackRenderingEngineId);
      if (!engine) return null;
      const vp: any = engine.getViewport(viewportId);
      if (!vp) return null;
      const element: HTMLElement | null = vp?.element ?? null;
      const canvases = element ? Array.from(element.querySelectorAll("canvas")) : [];
      const baseCanvas: HTMLCanvasElement | null = canvases[0] ?? vp?.canvas ?? vp?.getCanvas?.() ?? null;
      if (!baseCanvas) return null;

      const canvas = document.createElement("canvas");
      canvas.width = baseCanvas.width;
      canvas.height = baseCanvas.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;

      if (canvases.length) {
        canvases.forEach((layer) => {
          try {
            if (layer.width === canvas.width && layer.height === canvas.height) ctx.drawImage(layer, 0, 0);
            else ctx.drawImage(layer, 0, 0, canvas.width, canvas.height);
          } catch {
            // ignore
          }
        });
      } else {
        ctx.drawImage(baseCanvas, 0, 0);
      }

      if (element) {
        const svgs = Array.from(element.querySelectorAll("svg")) as SVGSVGElement[];
        for (const svg of svgs) {
          // eslint-disable-next-line no-await-in-loop
          await drawSvgToCanvas(ctx, svg, canvas.width, canvas.height);
        }
      }

      if (overlay?.targetViewportId === viewportId) {
        drawMeasurementOverlay(ctx, vp, overlay.pointsWorld, overlay.color);
      }

      return { canvas, viewport: vp };
    } catch {
      return null;
    }
  }, [drawMeasurementOverlay, fallbackRenderingEngineId, renderingEngineId]);

  const buildCompositeFromSnapshots = useCallback((shots: CapturedViewportSnapshot[]) => {
    const first = shots[0];
    if (!first) return null;
    const tileW = first.width;
    const tileH = first.height;
    const canvas = document.createElement("canvas");
    canvas.width = tileW * 2;
    canvas.height = tileH * 2;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    reportViewportOrder.forEach((entry, idx) => {
      const shot = shots.find((item) => item.viewportId === entry.viewportId);
      const x = (idx % 2) * tileW;
      const y = Math.floor(idx / 2) * tileH;
      if (shot) {
        ctx.drawImage(shot.canvas, x, y, tileW, tileH);
        return;
      }
      ctx.fillStyle = "#111";
      ctx.fillRect(x, y, tileW, tileH);
      ctx.fillStyle = "#bbb";
      ctx.font = "16px sans-serif";
      ctx.fillText(entry.label, x + 12, y + 24);
    });

    return { dataUrl: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height };
  }, []);

  const captureViewportSnapshots = useCallback(async (overlay?: { pointsWorld?: number[][]; color: string; targetViewportId?: string }) => {
    const shots: CapturedViewportSnapshot[] = [];
    for (const entry of reportViewportOrder) {
      // eslint-disable-next-line no-await-in-loop
      const captured = await captureViewportCanvas(entry.viewportId, overlay);
      if (!captured?.canvas) continue;
      shots.push({
        viewportId: entry.viewportId,
        label: entry.label,
        canvas: captured.canvas,
        dataUrl: captured.canvas.toDataURL("image/png"),
        width: captured.canvas.width,
        height: captured.canvas.height,
      });
    }
    return shots;
  }, [captureViewportCanvas]);

  const buildSnapshotBundle = useCallback(async (overlay?: { pointsWorld?: number[][]; color: string; targetViewportId?: string }): Promise<SnapshotBundle | null> => {
    const viewports = await captureViewportSnapshots(overlay);
    if (!viewports.length) return null;
    return { composite: buildCompositeFromSnapshots(viewports) ?? undefined, viewports };
  }, [buildCompositeFromSnapshots, captureViewportSnapshots]);

  const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const lerp = (from: number, to: number, t: number) => from + (to - from) * t;
  const lerpVec3 = (from?: number[] | null, to?: number[] | null, t?: number) => {
    if (!from || !to || from.length < 3 || to.length < 3 || typeof t !== "number") return to ?? from ?? null;
    return [
      lerp(Number(from[0]), Number(to[0]), t),
      lerp(Number(from[1]), Number(to[1]), t),
      lerp(Number(from[2]), Number(to[2]), t),
    ];
  };
  const normalizeVec3 = (value?: number[] | null) => {
    if (!value || value.length < 3) return null;
    const x = Number(value[0]);
    const y = Number(value[1]);
    const z = Number(value[2]);
    const len = Math.sqrt(x * x + y * y + z * z);
    if (!Number.isFinite(len) || len <= 0) return null;
    return [x / len, y / len, z / len];
  };
  const pickClosestPosition = (referencePosition?: number[] | null, optionA?: number[] | null, optionB?: number[] | null) => {
    if (!optionA) return optionB ?? null;
    if (!optionB) return optionA ?? null;
    const distA = distance3(referencePosition, optionA);
    const distB = distance3(referencePosition, optionB);
    if (distA === null) return optionA;
    if (distB === null) return optionA;
    return distA <= distB ? optionA : optionB;
  };

  const syncMprLinesOverlay = useCallback(() => {
    if (!renderingEngineId) return;
    try {
      const toolGroup = (csTools as any)?.ToolGroupManager?.getToolGroup?.(toolGroupId);
      const tool = toolGroup?.getToolInstance?.("MprLines") as
        | { _getViewportsInfo?: () => unknown[]; mprComputeToolCenter?: (viewportsInfo: unknown[]) => void; updateMprLines?: () => void; create3dMprLines?: () => void }
        | undefined;
      const viewportsInfo = tool?._getViewportsInfo?.();
      if (tool?.mprComputeToolCenter && Array.isArray(viewportsInfo) && viewportsInfo.length >= 2) tool.mprComputeToolCenter(viewportsInfo);
      tool?.updateMprLines?.();
      tool?.create3dMprLines?.();
      const engine = getRenderingEngine(renderingEngineId);
      engine?.render?.();
      engine?.renderViewports?.(["CT_AXIAL", "CT_SAGITTAL", "CT_CORONAL", "VOLUME_3D"]);
    } catch {
      // ignore
    }
  }, [renderingEngineId, toolGroupId]);

  const syncMprLinesOverlayFrame = useCallback(() => {
    if (!renderingEngineId) return;
    try {
      const toolGroup = (csTools as any)?.ToolGroupManager?.getToolGroup?.(toolGroupId);
      const tool = toolGroup?.getToolInstance?.("MprLines") as
        | { _getViewportsInfo?: () => unknown[]; mprComputeToolCenter?: (viewportsInfo: unknown[]) => void; updateMprLines?: () => void }
        | undefined;
      const viewportsInfo = tool?._getViewportsInfo?.();
      if (tool?.mprComputeToolCenter && Array.isArray(viewportsInfo) && viewportsInfo.length >= 2) tool.mprComputeToolCenter(viewportsInfo);
      tool?.updateMprLines?.();
    } catch {
      // ignore
    }
  }, [renderingEngineId, toolGroupId]);

  const resolveEffectiveCameraTargets = useCallback((state?: Pick<ReferenceEntry, "viewportCameras" | "mprPlanes"> | null) => {
    const cameraMap = new Map((state?.viewportCameras ?? []).map((item) => [item.viewportId, item]));
    const planeMap = new Map((state?.mprPlanes ?? []).map((item) => [item.viewportId, item]));
    const viewportIds = Array.from(new Set([...cameraMap.keys(), ...planeMap.keys()]));
    const targets: Array<ViewportCameraState | null> = viewportIds.map((viewportId) => {
      const camera = cameraMap.get(viewportId);
      const plane = planeMap.get(viewportId);
      const baseFocal = plane?.origin ?? camera?.focalPoint ?? null;
      const baseNormal = normalizeVec3(plane?.normal ?? camera?.viewPlaneNormal ?? null);
      const baseViewUp = normalizeVec3(camera?.viewUp ?? null);
      let position = camera?.position ?? null;
      if (baseFocal && baseNormal) {
        const baseDistance = Math.max(1, distance3(camera?.position ?? null, camera?.focalPoint ?? null) ?? 500);
        const optionA = [Number(baseFocal[0]) - Number(baseNormal[0]) * baseDistance, Number(baseFocal[1]) - Number(baseNormal[1]) * baseDistance, Number(baseFocal[2]) - Number(baseNormal[2]) * baseDistance];
        const optionB = [Number(baseFocal[0]) + Number(baseNormal[0]) * baseDistance, Number(baseFocal[1]) + Number(baseNormal[1]) * baseDistance, Number(baseFocal[2]) + Number(baseNormal[2]) * baseDistance];
        position = pickClosestPosition(camera?.position ?? null, optionA, optionB);
      }
      if (!camera && !plane) return null;
      return { viewportId, focalPoint: baseFocal, position, viewPlaneNormal: baseNormal, viewUp: baseViewUp, parallelScale: camera?.parallelScale ?? null };
    });
    return targets.filter((item): item is ViewportCameraState => Boolean(item));
  }, []);

  const animateViewportCameraTransition = useCallback(async (from: ViewportCameraState[] | undefined, to: ViewportCameraState[] | undefined, durationMs = 650) => {
    if (!renderingEngineId || !from?.length || !to?.length) return false;
    const engine = getRenderingEngine(renderingEngineId);
    if (!engine) return false;
    const fromMap = new Map(from.map((item) => [item.viewportId, item]));
    const targets = to.filter((item) => fromMap.has(item.viewportId));
    if (!targets.length) return false;
    await new Promise<void>((resolve) => {
      const startedAt = performance.now();
      const tick = (now: number) => {
        const t = Math.max(0, Math.min(1, (now - startedAt) / durationMs));
        for (const target of targets) {
          const source = fromMap.get(target.viewportId);
          const viewport: any = engine.getViewport(String(target.viewportId));
          if (!source || !viewport?.setCamera) continue;
          const nextCamera: Record<string, unknown> = {};
          const focalPoint = lerpVec3(source.focalPoint, target.focalPoint, t);
          const position = lerpVec3(source.position, target.position, t);
          const viewPlaneNormal = normalizeVec3(lerpVec3(source.viewPlaneNormal, target.viewPlaneNormal, t));
          const viewUp = normalizeVec3(lerpVec3(source.viewUp, target.viewUp, t));
          if (focalPoint) nextCamera.focalPoint = focalPoint;
          if (position) nextCamera.position = position;
          if (viewPlaneNormal) nextCamera.viewPlaneNormal = viewPlaneNormal;
          if (viewUp) nextCamera.viewUp = viewUp;
          if (Number.isFinite(source.parallelScale) && Number.isFinite(target.parallelScale)) nextCamera.parallelScale = lerp(Number(source.parallelScale), Number(target.parallelScale), t);
          else if (Number.isFinite(target.parallelScale)) nextCamera.parallelScale = Number(target.parallelScale);
          if (Object.keys(nextCamera).length) {
            viewport.setCamera(nextCamera);
            viewport.render?.();
          }
        }
        syncMprLinesOverlayFrame();
        try {
          engine.renderViewports(targets.map((item) => item.viewportId));
        } catch {
          // ignore
        }
        if (t >= 1) {
          resolve();
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    syncMprLinesOverlay();
    return true;
  }, [renderingEngineId, syncMprLinesOverlay, syncMprLinesOverlayFrame]);

  const applyStoredReferenceState = useCallback(async (state?: Pick<ReferenceEntry, "viewportCameras" | "mprPlanes">) => {
    if (!renderingEngineId || !state) return false;
    let applied = false;
    if (state.viewportCameras?.length) {
      applied = applyViewportCameras(renderingEngineId, state.viewportCameras as any) || applied;
      if (applied) {
        await delay(80);
        syncMprLinesOverlay();
      }
    }
    if (state.mprPlanes?.length) {
      applied = applyMprPlanes(renderingEngineId, state.mprPlanes as any) || applied;
      if (applied) {
        await delay(80);
        syncMprLinesOverlay();
      }
    }
    if (applied) {
      await delay(20);
      syncMprLinesOverlay();
    }
    return applied;
  }, [renderingEngineId, syncMprLinesOverlay]);

  const buildMeasuringReportAssets = useCallback(async (): Promise<MeasuringReportAssets | null> => {
    const restoreState = { viewportCameras: getViewportCameras(), mprPlanes: getMprPlanes() };
    let yourBundle: SnapshotBundle | null = null;
    let referenceBundle: SnapshotBundle | null = null;
    const candidateState = submittedCandidate ? { viewportCameras: submittedCandidate.viewportCameras, mprPlanes: submittedCandidate.mprPlanes } : null;

    if (candidateState?.viewportCameras?.length || candidateState?.mprPlanes?.length) {
      const applied = await applyStoredReferenceState(candidateState as any);
      if (applied) {
        await delay(120);
        yourBundle = await buildSnapshotBundle({ pointsWorld: submittedCandidate?.pointsWorld, color: "rgb(16, 185, 129)", targetViewportId: submittedCandidate?.viewportId });
      }
    }
    if (!yourBundle) {
      yourBundle = await buildSnapshotBundle({ pointsWorld: submittedCandidate?.pointsWorld, color: "rgb(16, 185, 129)", targetViewportId: submittedCandidate?.viewportId });
    }

    if (refForActive?.viewportCameras?.length || refForActive?.mprPlanes?.length) {
      const applied = await applyStoredReferenceState(refForActive);
      if (applied) {
        await delay(120);
        referenceBundle = await buildSnapshotBundle({ pointsWorld: refForActive?.pointsWorld, color: "rgb(245, 158, 11)", targetViewportId: refForActive?.viewportId });
      }
    }

    if (restoreState.viewportCameras?.length || restoreState.mprPlanes?.length) {
      await applyStoredReferenceState(restoreState as any);
    }

    const yourMap = new Map((yourBundle?.viewports ?? []).map((item) => [item.viewportId, item]));
    const referenceMap = new Map((referenceBundle?.viewports ?? []).map((item) => [item.viewportId, item]));
    const referenceCompositeUrl = referenceBundle?.composite?.dataUrl ?? refForActive?.referenceCompositeDataUrl;
    if (!yourBundle?.composite?.dataUrl && !referenceCompositeUrl) return null;

    return {
      yourCompositeUrl: yourBundle?.composite?.dataUrl,
      referenceCompositeUrl,
      viewportPairs: reportViewportOrder.map((entry) => ({
        viewportId: entry.viewportId,
        label: entry.label,
        yourSolutionUrl: yourMap.get(entry.viewportId)?.dataUrl,
        referenceSolutionUrl: referenceMap.get(entry.viewportId)?.dataUrl,
      })),
    };
  }, [applyStoredReferenceState, buildSnapshotBundle, getMprPlanes, getViewportCameras, refForActive, submittedCandidate]);

  const buildResultScreenshots = useCallback(async () => {
    const assets = await buildMeasuringReportAssets();
    if (!assets) return null;
    return { yourSolutionUrl: assets.yourCompositeUrl, referenceSolutionUrl: assets.referenceCompositeUrl };
  }, [buildMeasuringReportAssets]);

  const handleSubmit = useCallback(async (submit: () => void | Promise<void>) => {
    await submit();
    const screenshots = await buildResultScreenshots();
    setResultScreenshots(screenshots);
  }, [buildResultScreenshots]);

  const handleSaveReference = useCallback(async (saveRef: (acceptedDeviation?: { acceptedTolerance?: number; acceptedLocationToleranceMm?: number; referenceCompositeDataUrl?: string }) => void | Promise<void>, acceptedTolerance: number, acceptedLocationToleranceMm?: number) => {
    const referenceComposite = await (async () => {
      const snapshots = await captureViewportSnapshots();
      return buildCompositeFromSnapshots(snapshots);
    })();
    await saveRef({ acceptedTolerance, acceptedLocationToleranceMm, referenceCompositeDataUrl: referenceComposite?.dataUrl });
  }, [buildCompositeFromSnapshots, captureViewportSnapshots]);

  const applyReferencePlanes = useCallback(async () => {
    if (isReferencePreviewAnimating) return;
    setIsReferencePreviewAnimating(true);
    try {
      if (isShowingReferencePreview) {
        const currentCameras = getViewportCameras();
        const animated = await animateViewportCameraTransition(currentCameras, resolveEffectiveCameraTargets(referencePreviewRestoreState), animationDurationMs);
        const restored = animated || (await applyStoredReferenceState(referencePreviewRestoreState ?? undefined));
        if (restored) {
          syncMprLinesOverlay();
          setIsShowingReferencePreview(false);
          setReferencePreviewRestoreState(null);
        }
        return;
      }
      const restoreState = { viewportCameras: getViewportCameras(), mprPlanes: getMprPlanes() };
      const animated = await animateViewportCameraTransition(restoreState.viewportCameras, resolveEffectiveCameraTargets(refForActive), animationDurationMs);
      const switched = animated || (await applyStoredReferenceState(refForActive));
      if (!switched) return;
      syncMprLinesOverlay();
      setReferencePreviewRestoreState(restoreState as any);
      setIsShowingReferencePreview(true);
    } finally {
      setIsReferencePreviewAnimating(false);
    }
  }, [animateViewportCameraTransition, animationDurationMs, applyStoredReferenceState, getMprPlanes, getViewportCameras, isReferencePreviewAnimating, isShowingReferencePreview, refForActive, referencePreviewRestoreState, resolveEffectiveCameraTargets, syncMprLinesOverlay]);

  const resetPreviewState = useCallback(() => {
    setReferencePreviewRestoreState(null);
    setIsShowingReferencePreview(false);
    setIsReferencePreviewAnimating(false);
  }, []);

  const resetReportState = useCallback(() => {
    setResultScreenshots(null);
    resetPreviewState();
  }, [resetPreviewState]);

  const exportResultsPdf = useCallback(async () => {
    const ref = refForActive;
    const cand = submittedCandidate;
    if (!ref || !cand) return;
    const diff = typeof ref.value === "number" && typeof cand.value === "number" ? Math.abs(ref.value - cand.value) : null;
    const locationDistance = avgPointDistance(cand.pointsWorld, ref.pointsWorld);
    const valueScore = diff === null ? null : Math.max(0, 100 - (diff / Math.max(activeTaskTolerance, 0.001)) * 100);
    const locationScore =
      typeof locationDistance === "number" && typeof effectiveLocationToleranceMm === "number" && effectiveLocationToleranceMm > 0
        ? Math.max(0, 100 - (locationDistance / Math.max(effectiveLocationToleranceMm, 0.001)) * 100)
        : null;

    const planeMap = (arr: any[]) => {
      const map = new Map<string, { origin: number[] | null; normal: number[] | null }>();
      arr.forEach((p) => map.set(p.viewportId, { origin: p.origin, normal: p.normal }));
      return map;
    };
    const refMap = planeMap((ref.mprPlanes ?? []) as any[]);
    const candMap = planeMap((cand.mprPlanes ?? []) as any[]);
    const planeMetrics = ["CT_AXIAL", "CT_SAGITTAL", "CT_CORONAL"].map((viewportId) => {
      const referencePlane = refMap.get(viewportId);
      const candidatePlane = candMap.get(viewportId);
      return {
        viewportId,
        label: viewportId.includes("AXIAL") ? "Axial" : viewportId.includes("SAGITTAL") ? "Sagittal" : "Coronal",
        shiftErrMm: originDiffMm(referencePlane?.origin ?? null, candidatePlane?.origin ?? null),
        angleErrDeg: normalDiffDeg(referencePlane?.normal ?? null, candidatePlane?.normal ?? null),
        candidateOriginText: formatPoint(candidatePlane?.origin ?? null),
        candidateNormalText: formatPoint(candidatePlane?.normal ?? null),
        referenceOriginText: formatPoint(referencePlane?.origin ?? null),
        referenceNormalText: formatPoint(referencePlane?.normal ?? null),
      };
    });
    const worstPlane = planeMetrics.reduce((worst, current) => {
      const currentPenalty = Math.max(current.shiftErrMm ?? -1, current.angleErrDeg ?? -1);
      const worstPenalty = Math.max(worst.shiftErrMm ?? -1, worst.angleErrDeg ?? -1);
      return currentPenalty > worstPenalty ? current : worst;
    }, planeMetrics[0]);
    const scoreValues = [valueScore, locationScore].filter((value): value is number => typeof value === "number");
    const score = scoreValues.length ? scoreValues.reduce((sum, value) => sum + value, 0) / scoreValues.length : null;
    const reportAssets = await buildMeasuringReportAssets();
    const doc = new jsPDF({ unit: "pt", format: "a4" });

    const mprLikePlaneMetrics = planeMetrics.map((plane) => {
      const shiftScore =
        typeof plane.shiftErrMm === "number" && typeof effectiveLocationToleranceMm === "number" && effectiveLocationToleranceMm > 0
          ? Math.max(0, 100 - (plane.shiftErrMm / effectiveLocationToleranceMm) * 100)
          : null;
      const angleScore =
        typeof plane.angleErrDeg === "number" && activeTaskTolerance > 0
          ? Math.max(0, 100 - (plane.angleErrDeg / activeTaskTolerance) * 100)
          : null;
      const candidates = [shiftScore, angleScore].filter((value): value is number => typeof value === "number");

      return {
        ...plane,
        scorePercent: candidates.length ? candidates.reduce((sum, value) => sum + value, 0) / candidates.length : null,
      };
    });

    await renderMprPdfReport(doc, {
      title: "Measuring Test Result",
      subtitle: `${activeCaseTitle}. ${activeTaskTitle}`,
      status: stepResult.passed ? "PASS" : "FAIL",
      overallScore: score,
      mainProblem: stepResult.passed
        ? "The measurement value and placement are within tolerance."
        : stepResult.message ?? "The submitted measurement does not match the reference.",
      biggestDeviation: diff !== null ? `${diff.toFixed(2)} ${cand.unit}` : "n/a",
      weakestPlane: worstPlane?.label ?? "n/a",
      maxRotationError: worstPlane?.angleErrDeg ?? null,
      planeMetrics: mprLikePlaneMetrics,
      improvementHints: buildMeasuringImprovementHints({
        stepPassed: !!stepResult.passed,
        valueDiff: diff,
        valueTolerance: activeTaskTolerance,
        locationDistanceMm: locationDistance,
        locationToleranceMm: effectiveLocationToleranceMm ?? null,
        worstPlane,
      }),
      comparison: {
        yourSolutionTitle: "Your solution",
        referenceSolutionTitle: "Reference solution",
        yourCompositeUrl: reportAssets?.yourCompositeUrl ?? resultScreenshots?.yourSolutionUrl,
        referenceCompositeUrl: reportAssets?.referenceCompositeUrl ?? resultScreenshots?.referenceSolutionUrl,
        viewportPairs:
          reportAssets?.viewportPairs ??
          reportViewportOrder.map((entry) => ({ viewportId: entry.viewportId, label: entry.label })),
      },
      technical: {
        testId,
        caseId: activeCaseId,
        taskId: activeTaskId,
        viewportId: activeViewportId ?? cand.viewportId,
        message:
          stepResult.message ??
          `Measured ${typeof cand.value === "number" ? `${cand.value.toFixed(2)} ${cand.unit}` : "n/a"}, ` +
            `reference ${typeof ref.value === "number" ? `${ref.value.toFixed(2)} ${ref.unit}` : "n/a"}. ` +
            `Points ${formatPoints(cand.pointsWorld)} vs ${formatPoints(ref.pointsWorld)}.`,
        originToleranceMm: effectiveLocationToleranceMm ?? 0,
        normalToleranceDeg: activeTaskTolerance,
        toleranceLabel:
          `value +/-${activeTaskTolerance} ${activeTaskUnit}` +
          (typeof effectiveLocationToleranceMm === "number" ? `, location +/-${effectiveLocationToleranceMm} mm` : ""),
      },
    });

    doc.save(`measuring_${activeCaseId}_${activeTaskId}.pdf`);
  }, [activeCaseId, activeCaseTitle, activeTaskId, activeTaskTitle, activeTaskTolerance, activeTaskUnit, activeViewportId, buildMeasuringReportAssets, effectiveLocationToleranceMm, refForActive, resultScreenshots, stepResult, submittedCandidate, testId]);

  return {
    animationDurationMs,
    applyReferencePlanes,
    clearResultScreenshots: () => setResultScreenshots(null),
    exportResultsPdf,
    getMprPlanes,
    getViewportCameras,
    handleSaveReference,
    handleSubmit,
    isReferencePreviewAnimating,
    isShowingReferencePreview,
    resultScreenshots,
    resetPreviewState,
    resetReportState,
    setActiveViewportId,
    activeViewportId,
    setAnimationDurationMs,
    setRenderingEngineId,
  };
}