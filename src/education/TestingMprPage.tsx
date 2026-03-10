import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getRenderingEngine } from "@cornerstonejs/core";
import * as csTools from "@cornerstonejs/tools";
import { jsPDF } from "jspdf";

import { activateTool } from "../viewer/DCMviewer/ToolService";
import {
  buildSeriesIndex,
  pickDefaultSeries,
  sortSeriesImageIds,
  type SeriesRecord,
} from "../viewer/study/studyManager";

import TestingHelpModal from "./TestingHelpModal";
import TestingMeasuringToolbar from "./TestingMeasuringToolbar";

import TestingLeftPanel, { testingBtnClassName } from "./testing/core/TestingLeftPanel";
import TestingViewer from "./testing/core/TestingViewer";
import { useDatasetLoader } from "./testing/core/useDatasetLoader";
import { useTestingHelpModal } from "./testing/core/useTestingHelpModal";

import { MPR_TEST, MPR_TEST_CONFIG } from "./testing/mpr/mprConfig";
import { MEASURING_VOLUME_TOOLGROUP, useMeasuringToolset } from "./testing/measuring/MeasuringToolset";
import MprHintPanel from "./testing/mpr/MprHintPanel";
import MprResultPanel from "./testing/mpr/MprResultPanel";
import {
  buildMprImprovementHints,
  formatPlaneLabel,
  renderMprPdfReport,
} from "./testing/mpr/mprPdfReport";
import { scorePlanePose, type PlanePose } from "./testing/mpr/mprPlaneScoring";
import {
  applyMprPlanes,
  applyViewportCameras,
  formatPoint,
  normalDiffDeg,
  originDiffMm,
  readMprPlanes,
  readViewportCameras,
  type ViewportCameraState,
} from "./testing/measuring/mpr";
import { useMprSession, type StepResult } from "./testing/mpr/useMprSession";
import { useAuth } from "../auth/AuthContext";
import { useAttemptReporter } from "./testing/useAttemptReporter";
import {
  clearMprReferences,
  downloadMprReferences,
  importMprReferencesFile,
  loadMprReferences,
  type MprReferenceEntry,
} from "./testing/mpr/mprStorage";

const card =
  "rounded-2xl border border-white/10 bg-white/[0.04] shadow-lg shadow-black/30";
const field =
  "w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-zinc-100 outline-none focus:ring-2 focus:ring-white/10";
const animationDurationOptionsMs = [4000, 6000, 8000, 10000, 15000, 20000, 30000, 40000, 50000] as const;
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

type MprReportAssets = {
  yourCompositeUrl?: string;
  referenceCompositeUrl?: string;
  viewportPairs: Array<{
    viewportId: string;
    label: string;
    yourSolutionUrl?: string;
    referenceSolutionUrl?: string;
  }>;
};

function getInitialResults(): Record<string, StepResult> {
  const out: Record<string, StepResult> = {};
  for (const c of MPR_TEST_CONFIG.cases) {
    for (const t of c.tasks) {
      out[`${c.caseId}:${t.taskId}`] = { status: "todo", tries: 0 };
    }
  }
  return out;
}

export default function TestingMprPage() {
  const [stepIndex, setStepIndex] = useState<number>(0);
  const activeCase = MPR_TEST_CONFIG.cases[stepIndex];
  const activeTask = activeCase.tasks[0];

  const dataset = useDatasetLoader({
    caseAssetPath: activeCase.assetPath,
    caseIdForFilename: activeCase.caseId,
  });
  const toolset = useMeasuringToolset();

  const [refs, setRefs] = useState<Record<string, Record<string, MprReferenceEntry>>>({});
  const [results, setResults] = useState<Record<string, StepResult>>(getInitialResults());

  const [imageIds, setImageIds] = useState<string[]>([]);
  const [seriesList, setSeriesList] = useState<SeriesRecord[]>([]);
  const [selectedSeries, setSelectedSeries] = useState<SeriesRecord | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [acceptedMprOriginToleranceMm, setAcceptedMprOriginToleranceMm] = useState<number>(activeTask.mprOriginToleranceMm);
  const [acceptedMprNormalToleranceDeg, setAcceptedMprNormalToleranceDeg] = useState<number>(activeTask.mprNormalToleranceDeg);

  const [viewerResetSignal, setViewerResetSignal] = useState(0);
  const [taskStarted, setTaskStarted] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [renderingEngineId, setRenderingEngineId] = useState<string | undefined>(undefined);
  const [activeViewportId, setActiveViewportId] = useState<string | undefined>(undefined);
  const [resultScreenshots, setResultScreenshots] = useState<{
    yourSolutionUrl?: string;
    referenceSolutionUrl?: string;
  } | null>(null);
  const [referencePreviewRestoreState, setReferencePreviewRestoreState] = useState<
    Pick<MprReferenceEntry, "viewportCameras" | "mprPlanes"> | null
  >(null);
  const [isShowingReferencePreview, setIsShowingReferencePreview] = useState(false);
  const [isReferencePreviewAnimating, setIsReferencePreviewAnimating] = useState(false);
  const [animationDurationMs, setAnimationDurationMs] = useState<number>(40000);

  const pendingAutoLoadStepRef = useRef<number | null>(null);
  const { role } = useAuth();
  const author = useMemo(() => role === "PROFESSOR", [role]);

  const isLoading = dataset.status === "loading";

  const stepKey = `${activeCase.caseId}:${activeTask.taskId}`;
  const stepResult = results[stepKey] ?? { status: "todo", tries: 0 };
  const refForActive = refs?.[activeCase.caseId]?.[activeTask.taskId];
  const effectiveMprOriginToleranceMm =
    typeof refForActive?.mprOriginToleranceMm === "number"
      ? refForActive.mprOriginToleranceMm
      : activeTask.mprOriginToleranceMm;
  const effectiveMprNormalToleranceDeg =
    typeof refForActive?.mprNormalToleranceDeg === "number"
      ? refForActive.mprNormalToleranceDeg
      : activeTask.mprNormalToleranceDeg;

  const openResultRef = useRef<() => void>(() => {});
  const getMprPlanes = useCallback(() => {
    return readMprPlanes(renderingEngineId, toolset.viewports as any);
  }, [renderingEngineId, toolset.viewports]);

  const getViewportCameras = useCallback(() => {
    return readViewportCameras(renderingEngineId, toolset.viewports as any);
  }, [renderingEngineId, toolset.viewports]);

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

  const captureViewportCanvas = async (viewportId: string) => {
    try {
      const engine = getRenderingEngine(renderingEngineId ?? toolset.renderingEngineId);
      if (!engine) return null;
      const vp: any = engine.getViewport(viewportId);
      if (!vp) return null;
      const element: HTMLElement | null = vp?.element ?? null;
      const canvases = element ? Array.from(element.querySelectorAll("canvas")) : [];
      const baseCanvas: HTMLCanvasElement | null =
        canvases[0] ?? vp?.canvas ?? vp?.getCanvas?.() ?? null;
      if (!baseCanvas) return null;

      const canvas = document.createElement("canvas");
      canvas.width = baseCanvas.width;
      canvas.height = baseCanvas.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;

      if (canvases.length) {
        canvases.forEach((layer) => {
          try {
            if (layer.width === canvas.width && layer.height === canvas.height) {
              ctx.drawImage(layer, 0, 0);
            } else {
              ctx.drawImage(layer, 0, 0, canvas.width, canvas.height);
            }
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
          // Overlay SVGs (crosshair lines) on top of canvas.
          // eslint-disable-next-line no-await-in-loop
          await drawSvgToCanvas(ctx, svg, canvas.width, canvas.height);
        }
      }

      return canvas;
    } catch {
      return null;
    }
  };

  const buildCompositeFromSnapshots = (shots: CapturedViewportSnapshot[]) => {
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

    return {
      dataUrl: canvas.toDataURL("image/png"),
      width: canvas.width,
      height: canvas.height,
    };
  };

  const captureViewportSnapshots = async () => {
    const shots: CapturedViewportSnapshot[] = [];
    for (const entry of reportViewportOrder) {
      // eslint-disable-next-line no-await-in-loop
      const canvas = await captureViewportCanvas(entry.viewportId);
      if (!canvas) continue;
      shots.push({
        viewportId: entry.viewportId,
        label: entry.label,
        canvas,
        dataUrl: canvas.toDataURL("image/png"),
        width: canvas.width,
        height: canvas.height,
      });
    }
    return shots;
  };

  const buildMprComposite = async () => {
    const snapshots = await captureViewportSnapshots();
    return buildCompositeFromSnapshots(snapshots);
  };

  const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const lerp = (from: number, to: number, t: number) => from + (to - from) * t;
  const lerpVec3 = (from?: number[] | null, to?: number[] | null, t?: number) => {
    if (!from || !to || from.length < 3 || to.length < 3 || typeof t !== "number") {
      return to ?? from ?? null;
    }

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
  const distance3 = (a?: number[] | null, b?: number[] | null) => {
    if (!a || !b || a.length < 3 || b.length < 3) return null;
    return Math.sqrt(
      Math.pow(Number(a[0]) - Number(b[0]), 2) +
        Math.pow(Number(a[1]) - Number(b[1]), 2) +
        Math.pow(Number(a[2]) - Number(b[2]), 2)
    );
  };
  const pickClosestPosition = (
    referencePosition?: number[] | null,
    optionA?: number[] | null,
    optionB?: number[] | null
  ) => {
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
      const toolGroup = (csTools as any)?.ToolGroupManager?.getToolGroup?.(
        MEASURING_VOLUME_TOOLGROUP.toolGroupId
      );
      const tool = toolGroup?.getToolInstance?.("MprLines") as
        | {
            _getViewportsInfo?: () => unknown[];
            mprComputeToolCenter?: (viewportsInfo: unknown[]) => void;
            updateMprLines?: () => void;
            create3dMprLines?: () => void;
          }
        | undefined;

      const viewportsInfo = tool?._getViewportsInfo?.();
      if (tool?.mprComputeToolCenter && Array.isArray(viewportsInfo) && viewportsInfo.length >= 2) {
        tool.mprComputeToolCenter(viewportsInfo);
      }

      tool?.updateMprLines?.();
      tool?.create3dMprLines?.();

      const engine = getRenderingEngine(renderingEngineId);
      engine?.render?.();
      engine?.renderViewports?.(["CT_AXIAL", "CT_SAGITTAL", "CT_CORONAL", "VOLUME_3D"]);
    } catch {
      // ignore overlay sync failures
    }
  }, [renderingEngineId]);

  const syncMprLinesOverlayFrame = useCallback(() => {
    if (!renderingEngineId) return;

    try {
      const toolGroup = (csTools as any)?.ToolGroupManager?.getToolGroup?.(
        MEASURING_VOLUME_TOOLGROUP.toolGroupId
      );
      const tool = toolGroup?.getToolInstance?.("MprLines") as
        | {
            _getViewportsInfo?: () => unknown[];
            mprComputeToolCenter?: (viewportsInfo: unknown[]) => void;
            updateMprLines?: () => void;
          }
        | undefined;

      const viewportsInfo = tool?._getViewportsInfo?.();
      if (tool?.mprComputeToolCenter && Array.isArray(viewportsInfo) && viewportsInfo.length >= 2) {
        tool.mprComputeToolCenter(viewportsInfo);
      }

      tool?.updateMprLines?.();
    } catch {
      // ignore per-frame overlay sync failures
    }
  }, [renderingEngineId]);

  const resolveEffectiveCameraTargets = useCallback(
    (state?: Pick<MprReferenceEntry, "viewportCameras" | "mprPlanes"> | null) => {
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
            const optionA = [
              Number(baseFocal[0]) - Number(baseNormal[0]) * baseDistance,
              Number(baseFocal[1]) - Number(baseNormal[1]) * baseDistance,
              Number(baseFocal[2]) - Number(baseNormal[2]) * baseDistance,
            ];
            const optionB = [
              Number(baseFocal[0]) + Number(baseNormal[0]) * baseDistance,
              Number(baseFocal[1]) + Number(baseNormal[1]) * baseDistance,
              Number(baseFocal[2]) + Number(baseNormal[2]) * baseDistance,
            ];

            position = pickClosestPosition(camera?.position ?? null, optionA, optionB);
          }

          if (!camera && !plane) return null;

          return {
            viewportId,
            focalPoint: baseFocal,
            position,
            viewPlaneNormal: baseNormal,
            viewUp: baseViewUp,
            parallelScale: camera?.parallelScale ?? null,
          };
        });

      return targets.filter((item): item is ViewportCameraState => Boolean(item));
    },
    []
  );

  const animateViewportCameraTransition = useCallback(
    async (
      from: ViewportCameraState[] | undefined,
      to: ViewportCameraState[] | undefined,
      durationMs = 650
    ) => {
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
            const viewPlaneNormal = normalizeVec3(
              lerpVec3(source.viewPlaneNormal, target.viewPlaneNormal, t)
            );
            const viewUp = normalizeVec3(lerpVec3(source.viewUp, target.viewUp, t));

            if (focalPoint) nextCamera.focalPoint = focalPoint;
            if (position) nextCamera.position = position;
            if (viewPlaneNormal) nextCamera.viewPlaneNormal = viewPlaneNormal;
            if (viewUp) nextCamera.viewUp = viewUp;

            if (Number.isFinite(source.parallelScale) && Number.isFinite(target.parallelScale)) {
              nextCamera.parallelScale = lerp(
                Number(source.parallelScale),
                Number(target.parallelScale),
                t
              );
            } else if (Number.isFinite(target.parallelScale)) {
              nextCamera.parallelScale = Number(target.parallelScale);
            }

            if (Object.keys(nextCamera).length) {
              viewport.setCamera(nextCamera);
              viewport.render?.();
            }
          }

          syncMprLinesOverlayFrame();

          try {
            engine.renderViewports(targets.map((item) => item.viewportId));
          } catch {
            // ignore intermediate render failures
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
    },
    [renderingEngineId, syncMprLinesOverlay, syncMprLinesOverlayFrame]
  );

  const applyStoredReferenceState = useCallback(
    async (state?: Pick<MprReferenceEntry, "viewportCameras" | "mprPlanes">) => {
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
    },
    [renderingEngineId, syncMprLinesOverlay]
  );

  const buildSnapshotBundle = async (): Promise<SnapshotBundle | null> => {
    const viewports = await captureViewportSnapshots();
    if (!viewports.length) return null;

    return {
      composite: buildCompositeFromSnapshots(viewports) ?? undefined,
      viewports,
    };
  };

  const buildMprReportAssets = async (): Promise<MprReportAssets | null> => {
    const restoreState = {
      viewportCameras: getViewportCameras(),
      mprPlanes: getMprPlanes(),
    };

    let yourBundle: SnapshotBundle | null = null;
    let referenceBundle: SnapshotBundle | null = null;

    const candidateState = submittedCandidate
      ? {
          viewportCameras: submittedCandidate.viewportCameras,
          mprPlanes: submittedCandidate.mprPlanes,
        }
      : null;

    if (candidateState?.viewportCameras?.length || candidateState?.mprPlanes?.length) {
      const applied = await applyStoredReferenceState(candidateState);
      if (applied) {
        await delay(120);
        yourBundle = await buildSnapshotBundle();
      }
    }

    if (!yourBundle) {
      yourBundle = await buildSnapshotBundle();
    }

    if (refForActive?.viewportCameras?.length || refForActive?.mprPlanes?.length) {
      const applied = await applyStoredReferenceState(refForActive);
      if (applied) {
        await delay(120);
        referenceBundle = await buildSnapshotBundle();
      }
    }

    if (restoreState.viewportCameras?.length || restoreState.mprPlanes?.length) {
      await applyStoredReferenceState(restoreState);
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
  };

  const buildResultScreenshots = async () => {
    const assets = await buildMprReportAssets();
    if (!assets) return null;

    return {
      yourSolutionUrl: assets.yourCompositeUrl,
      referenceSolutionUrl: assets.referenceCompositeUrl,
    };
  };

  const exportResultsPdf = async () => {
    const ref = refForActive;
    const cand = submittedCandidate;
    if (!ref || !cand) return;
    const refMpr = ref.mprPlanes ?? [];
    const candMpr = cand.mprPlanes ?? [];
    const planeMap = (arr: any[]) => {
      const map = new Map<string, { origin: number[] | null; normal: number[] | null }>();
      arr.forEach((p) => map.set(p.viewportId, { origin: p.origin, normal: p.normal }));
      return map;
    };

    const refMap = planeMap(refMpr as any[]);
    const candMap = planeMap(candMpr as any[]);
    const ids = ["CT_AXIAL", "CT_SAGITTAL", "CT_CORONAL"];
    const toPose = (plane?: { origin: number[] | null; normal: number[] | null } | null): PlanePose | null => {
      if (!plane?.origin || !plane?.normal || plane.origin.length < 3 || plane.normal.length < 3) {
        return null;
      }

      return {
        p: [Number(plane.origin[0]), Number(plane.origin[1]), Number(plane.origin[2])],
        n: [Number(plane.normal[0]), Number(plane.normal[1]), Number(plane.normal[2])],
      };
    };

    const planeMetrics = ids.map((id) => {
      const r = refMap.get(id);
      const c = candMap.get(id);
      const oDiff = originDiffMm(r?.origin ?? null, c?.origin ?? null);
      const nDiff = normalDiffDeg(r?.normal ?? null, c?.normal ?? null);
      const refPose = toPose(r);
      const candPose = toPose(c);
      const score =
        refPose && candPose
          ? (() => {
              try {
                return scorePlanePose(refPose, candPose, {
                  tolAngleDeg: effectiveMprNormalToleranceDeg,
                  tolShiftMm: effectiveMprOriginToleranceMm,
                });
              } catch {
                return null;
              }
            })()
          : null;

      return {
        viewportId: id,
        label: formatPlaneLabel(id),
        scorePercent: score?.score ?? null,
        shiftErrMm: score?.shiftErrMm ?? oDiff,
        angleErrDeg: score?.angleErrDeg ?? nDiff,
        candidateOriginText: formatPoint(c?.origin ?? null),
        candidateNormalText: formatPoint(c?.normal ?? null),
        referenceOriginText: formatPoint(r?.origin ?? null),
        referenceNormalText: formatPoint(r?.normal ?? null),
      };
    });

    const scoredPlanes = planeMetrics.filter((item) => typeof item.scorePercent === "number");
    const overallScore =
      scoredPlanes.length > 0
        ? scoredPlanes.reduce((sum, item) => sum + Number(item.scorePercent ?? 0), 0) / scoredPlanes.length
        : null;
    const weakestPlane =
      scoredPlanes.length > 0
        ? scoredPlanes.reduce((worst, current) => ((current.scorePercent ?? 0) < (worst.scorePercent ?? 100) ? current : worst), scoredPlanes[0])
        : planeMetrics[0] ?? null;
    const maxShiftPlane =
      planeMetrics.length > 0
        ? planeMetrics.reduce((worst, current) => ((current.shiftErrMm ?? -1) > (worst.shiftErrMm ?? -1) ? current : worst), planeMetrics[0])
        : null;
    const maxAnglePlane =
      planeMetrics.length > 0
        ? planeMetrics.reduce((worst, current) => ((current.angleErrDeg ?? -1) > (worst.angleErrDeg ?? -1) ? current : worst), planeMetrics[0])
        : null;

    const shiftRatio =
      typeof maxShiftPlane?.shiftErrMm === "number"
        ? maxShiftPlane.shiftErrMm / Math.max(effectiveMprOriginToleranceMm, 0.001)
        : 0;
    const angleRatio =
      typeof maxAnglePlane?.angleErrDeg === "number"
        ? maxAnglePlane.angleErrDeg / Math.max(effectiveMprNormalToleranceDeg, 0.001)
        : 0;

    const reportAssets = await buildMprReportAssets();
    const doc = new jsPDF({ unit: "pt", format: "a4" });

    await renderMprPdfReport(doc, {
      title: "MPR Lines Test Result",
      subtitle: `${activeCase.title}. ${activeTask.title}`,
      status: stepResult.passed ? "PASS" : "FAIL",
      overallScore,
      mainProblem: stepResult.passed
        ? "All evaluated MPR planes are within tolerance."
        : shiftRatio >= angleRatio
          ? "The MPR plane center is outside the allowed tolerance."
          : "Plane orientation is outside the allowed tolerance.",
      biggestDeviation: maxShiftPlane
        ? `${maxShiftPlane.label} ${typeof maxShiftPlane.shiftErrMm === "number" ? maxShiftPlane.shiftErrMm.toFixed(1) + " mm" : "n/a"}`
        : "n/a",
      weakestPlane: weakestPlane
        ? `${weakestPlane.label}, ${typeof weakestPlane.shiftErrMm === "number" ? weakestPlane.shiftErrMm.toFixed(1) + " mm" : "n/a"}`
        : "n/a",
      maxRotationError: maxAnglePlane?.angleErrDeg ?? null,
      planeMetrics,
      improvementHints: buildMprImprovementHints(
        planeMetrics,
        effectiveMprOriginToleranceMm,
        effectiveMprNormalToleranceDeg,
        !!stepResult.passed
      ),
      comparison: {
        yourSolutionTitle: "Your solution",
        referenceSolutionTitle: "Reference solution",
        yourCompositeUrl: reportAssets?.yourCompositeUrl ?? resultScreenshots?.yourSolutionUrl,
        referenceCompositeUrl: reportAssets?.referenceCompositeUrl ?? resultScreenshots?.referenceSolutionUrl,
        viewportPairs:
          reportAssets?.viewportPairs ??
          reportViewportOrder.map((entry) => ({
            viewportId: entry.viewportId,
            label: entry.label,
          })),
      },
      technical: {
        testId: MPR_TEST.testId,
        caseId: activeCase.caseId,
        taskId: activeTask.taskId,
        viewportId: activeViewportId ?? cand.viewportId,
        message: stepResult.message,
        originToleranceMm: effectiveMprOriginToleranceMm,
        normalToleranceDeg: effectiveMprNormalToleranceDeg,
      },
    });

    doc.save(`mpr_${activeCase.caseId}_${activeTask.taskId}.pdf`);
  };

  const {
    candidate,
    submittedCandidate,
    saveRef,
    submit,
    setCandidate,
    setSubmittedCandidate,
  } = useMprSession({
    test: MPR_TEST,
    activeCaseId: activeCase.caseId,
    activeTaskId: activeTask.taskId,
    activeTask,
    author,
    stepKey,
    setResults,
    setRefs,
    onError: setError,
    onOpenResult: () => openResultRef.current(),
    getMprPlanes,
    getViewportCameras,
    getActiveViewportId: () => activeViewportId,
  });

  const { isSubmitting, submitError } = useAttemptReporter({
    testId: MPR_TEST.testId,
    stepKey,
    activeCaseId: activeCase.caseId,
    activeTaskId: activeTask.taskId,
    stepResult,
    results,
  });

  const uiError = error ?? dataset.error ?? submitError ?? null;

  useEffect(() => {
    setRefs(loadMprReferences(MPR_TEST.testId));
  }, []);

  useEffect(() => {
    setAcceptedMprOriginToleranceMm(effectiveMprOriginToleranceMm);
    setAcceptedMprNormalToleranceDeg(effectiveMprNormalToleranceDeg);
  }, [effectiveMprNormalToleranceDeg, effectiveMprOriginToleranceMm, stepKey]);

  useEffect(() => {
    dataset.reset();
    setError(null);
    setImageIds([]);
    setSeriesList([]);
    setSelectedSeries(null);
    setTaskStarted(false);
    setResultScreenshots(null);
    setReferencePreviewRestoreState(null);
    setIsShowingReferencePreview(false);
    setIsReferencePreviewAnimating(false);
    setCandidate(null);
    setSubmittedCandidate(null);

    if (pendingAutoLoadStepRef.current === stepIndex) {
      pendingAutoLoadStepRef.current = null;
      void dataset.load();
    }
  }, [dataset.load, dataset.reset, stepIndex]);

  useEffect(() => {
    if (!dataset.imageIds.length) {
      setImageIds([]);
      setSeriesList([]);
      setSelectedSeries(null);
      setReferencePreviewRestoreState(null);
      setIsShowingReferencePreview(false);
      return;
    }

    const index = buildSeriesIndex(dataset.imageIds);
    setSeriesList(index);

    const best = pickDefaultSeries(index);
    setSelectedSeries(best);

    if (best) setImageIds(sortSeriesImageIds(best));
    else setImageIds(dataset.imageIds);

    setTaskStarted(false);
    setReferencePreviewRestoreState(null);
    setIsShowingReferencePreview(false);
    setCandidate(null);
    setSubmittedCandidate(null);
  }, [dataset.imageIds]);

  const loadCaseDataset = async () => {
    setError(null);
    setViewerResetSignal((n) => n + 1);
    dataset.reset();
    await dataset.load();
  };

  const requestStep = (idx: number) => {
    if (idx < 0 || idx >= MPR_TEST_CONFIG.cases.length) return;
    setViewerResetSignal((n) => n + 1);
    dataset.reset();
    pendingAutoLoadStepRef.current = idx;
    setStepIndex(idx);
  };

  const onSelectSeries = (seriesInstanceUid: string) => {
    const s = seriesList.find((x) => x.seriesInstanceUid === seriesInstanceUid) ?? null;
    setSelectedSeries(s);

    if (s) setImageIds(sortSeriesImageIds(s));
    else setImageIds([]);

    setTaskStarted(false);
    setCandidate(null);
    setSubmittedCandidate(null);
  };

  const resetCurrentTaskState = () => {
    setTaskStarted(false);
    setReferencePreviewRestoreState(null);
    setIsShowingReferencePreview(false);
    setCandidate(null);
    setSubmittedCandidate(null);
    setError(null);
    setResults((prev) => ({
      ...prev,
      [stepKey]: { status: "todo", tries: 0 },
    }));
  };

  const onResetAll = () => {
    const ok = window.confirm(
      "Do you really want to reset? This will clear the full MPR setup and the task state."
    );
    if (!ok) return;

    try {
      (csTools as any)?.annotation?.state?.removeAllAnnotations?.();
    } catch {
      // ignore
    }

    setViewerResetSignal((n) => n + 1);
    activateTool(MEASURING_VOLUME_TOOLGROUP.toolGroupId, "Pan");
    help.closeHelp();
    resetCurrentTaskState();
  };

  const startTask = () => {
    setTaskStarted(true);
    setResultScreenshots(null);
    setReferencePreviewRestoreState(null);
    setIsShowingReferencePreview(false);
    setCandidate(null);
    setError(null);
    setResults((prev) => ({
      ...prev,
      [stepKey]: { ...stepResult, status: "inProgress", message: undefined },
    }));
  };

  const helpSection = "rounded-xl border border-white/10 bg-black/20 p-3";

  const handleSaveReference = useCallback(async () => {
    const referenceComposite = await buildMprComposite();
    saveRef({
      mprOriginToleranceMm: acceptedMprOriginToleranceMm,
      mprNormalToleranceDeg: acceptedMprNormalToleranceDeg,
      referenceCompositeDataUrl: referenceComposite?.dataUrl,
    });
  }, [acceptedMprNormalToleranceDeg, acceptedMprOriginToleranceMm, buildMprComposite, saveRef]);

  const applyReferencePlanes = useCallback(async () => {
    if (isReferencePreviewAnimating) return;

    setIsReferencePreviewAnimating(true);

    try {
    if (isShowingReferencePreview) {
      const currentCameras = getViewportCameras();
      const animated = await animateViewportCameraTransition(
        currentCameras,
        resolveEffectiveCameraTargets(referencePreviewRestoreState),
        animationDurationMs
      );

      const restored = animated || (await applyStoredReferenceState(referencePreviewRestoreState ?? undefined));
      if (restored) {
        syncMprLinesOverlay();
        setIsShowingReferencePreview(false);
        setReferencePreviewRestoreState(null);
      }
      return;
    }

    const restoreState = {
      viewportCameras: getViewportCameras(),
      mprPlanes: getMprPlanes(),
    };

    const animated = await animateViewportCameraTransition(
      restoreState.viewportCameras,
      resolveEffectiveCameraTargets(refForActive),
      animationDurationMs
    );

    const switched = animated || (await applyStoredReferenceState(refForActive));
    if (!switched) return;

    syncMprLinesOverlay();
    setReferencePreviewRestoreState(restoreState);
    setIsShowingReferencePreview(true);
    } finally {
      setIsReferencePreviewAnimating(false);
    }
  }, [
    animateViewportCameraTransition,
    applyStoredReferenceState,
    getMprPlanes,
    getViewportCameras,
    isReferencePreviewAnimating,
    isShowingReferencePreview,
    refForActive,
    referencePreviewRestoreState,
    resolveEffectiveCameraTargets,
    syncMprLinesOverlay,
    animationDurationMs,
  ]);

  const handleSubmit = async () => {
    submit();
    const screenshots = await buildResultScreenshots();
    setResultScreenshots(screenshots);
  };

  const help = useTestingHelpModal({
    introSessionKey: "dp.testing.mpr.intro.v1",
    getCloseLabel: (mode) => (mode === "intro" ? "Understood" : "Close"),
    getTitle: (mode) =>
      mode === "intro"
        ? "How to work with the MPR lines test"
        : mode === "hint"
          ? `Hint — ${activeCase.title}`
          : `Result — ${activeCase.title}`,
    getSubtitle: (mode) => (mode === "intro" ? "Education → Testing → MPR Lines" : `${activeTask.title}`),
    renderBody: (mode) => {
      if (mode === "intro") {
        return (
          <>
            <div className={helpSection}>
              This page tests MPR line setup. It contains 3 steps (Step 1-3), and each step has its own ZIP dataset.
            </div>
            <div className={helpSection + " grid gap-2"}>
              <div className="font-semibold text-zinc-100">Workflow</div>
              <div>1) Select a step on the left.</div>
              <div>2) Click "Start task" and adjust the MPR lines.</div>
              <div>3) Click "Submit".</div>
            </div>
          </>
        );
      }

      if (mode === "hint") {
        return (
          <MprHintPanel
            helpSectionClass={helpSection}
            activeTask={activeTask}
            refForActive={refForActive}
          />
        );
      }

      return (
        <MprResultPanel
          helpSectionClass={helpSection}
          stepResult={stepResult}
          activeTask={activeTask}
          refForActive={refForActive}
          resultCandidate={submittedCandidate}
          activeViewportId={activeViewportId}
          resultScreenshots={resultScreenshots ?? undefined}
          isShowingReferencePreview={isShowingReferencePreview}
          isReferencePreviewAnimating={isReferencePreviewAnimating}
          onExportPdf={exportResultsPdf}
        />
      );
    },
  });

  useEffect(() => {
    openResultRef.current = () => help.openHelp("result");
  }, [help]);

  const alertNode = uiError ? (
    <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{uiError}</div>
  ) : null;

  const caseItems = MPR_TEST_CONFIG.cases.map((c) => {
    const k = `${c.caseId}:${c.tasks[0].taskId}`;
    const r = results[k];
    const badge =
      r?.status === "submitted" ? (r.passed ? "OK" : "FAIL") : r?.status === "inProgress" ? "RUN" : "TODO";
    const badgeClassName =
      badge === "OK"
        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-100"
        : badge === "FAIL"
          ? "border-red-500/30 bg-red-500/10 text-red-100"
          : "border-white/10 bg-black/20 text-zinc-300";

    return {
      caseId: c.caseId,
      title: c.title,
      subtitle: c.tasks[0].title,
      badgeText: badge,
      badgeClassName,
    };
  });

  return (
    <>
      <TestingHelpModal
        open={help.open}
        title={help.title}
        subtitle={help.subtitle}
        body={help.body}
        onClose={help.closeHelp}
        closeLabel={help.closeLabel}
      />

      <div className={`${card} h-full min-h-0 overflow-hidden`} style={{ display: "grid", gridTemplateColumns: "380px 1fr" }}>
        <TestingLeftPanel
          headerTitle="Education - MPR lines test"
          headerSubtitle={`Mode: ${author ? "author" : "student"}.`}
          headerTag="MPR"
          inlineActiveDetails={detailsOpen}
          showStandaloneDetails={false}
          alert={alertNode}
          cases={caseItems}
          activeCaseIndex={stepIndex}
          isLoading={isLoading}
          onSelectCase={(idx) => {
            if (isLoading) return;
            setDetailsOpen(true);
            requestStep(idx);
          }}
          onReloadActiveCase={() => {
            if (isLoading) return;
            if (!detailsOpen) {
              setDetailsOpen(true);
              void loadCaseDataset();
              return;
            }
            void loadCaseDataset();
          }}
          activeTaskTitle={`${activeCase.title}. ${activeTask.title}`}
          activeTaskHint={activeTask.hint}
          taskActionButton={
            <button
              className={testingBtnClassName + " w-full justify-start"}
              type="button"
              disabled={isLoading}
              onClick={() => help.openHelp(stepResult.status === "submitted" ? "result" : "hint")}
            >
              {stepResult.status === "submitted" ? "Result" : "Assignment"}
            </button>
          }
          actions={
            <>
              <button className={testingBtnClassName} onClick={startTask} disabled={!imageIds.length || isLoading}>
                Start task
              </button>

              {author ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    className={testingBtnClassName}
                    onClick={() => void handleSaveReference()}
                    disabled={isLoading}
                  >
                    Save reference
                  </button>
                  <button
                    className={testingBtnClassName}
                    onClick={() => downloadMprReferences(MPR_TEST.testId)}
                    disabled={isLoading}
                  >
                    Export JSON
                  </button>
                </div>
              ) : null}

              {author ? (
                <div className="grid grid-cols-2 gap-2">
                  <label className={testingBtnClassName + " cursor-pointer"}>
                    Import JSON
                    <input
                      type="file"
                      accept="application/json,.json"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        try {
                          await importMprReferencesFile(MPR_TEST.testId, f);
                          setRefs(loadMprReferences(MPR_TEST.testId));
                          setError(null);
                        } catch (err: any) {
                          setError(err?.message ?? "Failed to import JSON.");
                        }
                      }}
                    />
                  </label>
                  <button
                    className={testingBtnClassName}
                    onClick={() => {
                      clearMprReferences(MPR_TEST.testId);
                      setRefs(loadMprReferences(MPR_TEST.testId));
                    }}
                    disabled={isLoading}
                  >
                    Clear refs
                  </button>
                </div>
              ) : null}
            </>
          }
          extraSections={
            <>
              {author ? (
                <div className="mt-2 rounded-xl border border-white/10 bg-black/10 p-3">
                  <div className="text-xs font-semibold text-zinc-300">Accepted tolerance</div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <label className="grid gap-1 text-xs text-zinc-300">
                      Origin (mm)
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        className={field}
                        value={acceptedMprOriginToleranceMm}
                        onChange={(e) => setAcceptedMprOriginToleranceMm(Math.max(0, Number(e.target.value) || 0))}
                        disabled={isLoading}
                      />
                    </label>
                    <label className="grid gap-1 text-xs text-zinc-300">
                      Normal (°)
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        className={field}
                        value={acceptedMprNormalToleranceDeg}
                        onChange={(e) => setAcceptedMprNormalToleranceDeg(Math.max(0, Number(e.target.value) || 0))}
                        disabled={isLoading}
                      />
                    </label>
                  </div>
                </div>
              ) : null}

              <div className="mt-2 rounded-xl border border-white/10 bg-black/10 p-3">
                <div className="text-xs font-semibold text-zinc-300">Reference</div>
                {refForActive ? (
                  <div className="mt-1 text-xs text-zinc-100">
                    MPR planes: {refForActive.mprPlanes?.length ?? 0}
                    {refForActive.viewportId ? <span className="ml-2 text-zinc-400">({refForActive.viewportId})</span> : null}
                    <div className="mt-1 text-[11px] text-zinc-400">
                      Tolerance: origin +/-{effectiveMprOriginToleranceMm} mm, normal +/-{effectiveMprNormalToleranceDeg} deg
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-zinc-400">
                    Not saved. {author ? "Adjust MPR and save it." : "Ask the author for a reference or import one."}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-black/10 p-3">
                <div className="text-xs font-semibold text-zinc-300">Latest setup</div>
                {candidate ? (
                  <div className="mt-1 text-xs text-zinc-100">
                    MPR planes: {candidate.mprPlanes?.length ?? 0}
                    {candidate.viewportId ? <span className="ml-2 text-zinc-400">({candidate.viewportId})</span> : null}
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-zinc-400">Nothing yet.</div>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-black/10 p-3">
                <div className="text-xs font-semibold text-zinc-300">Result</div>
                {stepResult.status === "submitted" ? (
                  <div className="mt-1 text-xs text-zinc-100">
                    <span className={stepResult.passed ? "text-emerald-200" : "text-red-200"}>
                      {stepResult.passed ? "OK" : "FAIL"}
                    </span>
                    {stepResult.message ? <div className="mt-1 text-[11px] text-zinc-400">{stepResult.message}</div> : null}
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-zinc-400">Not submitted yet.</div>
                )}
              </div>

              {seriesList.length > 1 ? (
                <div className="mt-3">
                  <div className="text-xs font-semibold text-zinc-300">Series</div>
                  <select
                    className={field + " mt-2"}
                    value={selectedSeries?.seriesInstanceUid ?? ""}
                    onChange={(e) => onSelectSeries(e.target.value)}
                    disabled={isLoading}
                  >
                    {seriesList.map((s) => (
                      <option key={s.seriesInstanceUid} value={s.seriesInstanceUid}>
                        {(s.modality ?? "NA").toUpperCase()} | {s.instances.length} | {s.seriesKind}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </>
          }
          footerActions={
            <>
              {stepResult.status === "submitted" && refForActive ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    className={testingBtnClassName + " justify-center"}
                    onClick={() => {
                      void applyReferencePlanes();
                    }}
                    disabled={isReferencePreviewAnimating || isLoading}
                  >
                    {isReferencePreviewAnimating
                      ? "Animating..."
                      : isShowingReferencePreview
                        ? "Restore"
                        : "Animation"}
                  </button>

                  <select
                    className={field}
                    value={animationDurationMs}
                    onChange={(e) => setAnimationDurationMs(Number(e.target.value) || 40000)}
                    disabled={isReferencePreviewAnimating || isLoading}
                    aria-label="Animation duration in milliseconds"
                  >
                    {animationDurationOptionsMs.map((duration) => (
                      <option key={duration} value={duration}>
                        {duration} ms
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <button
                className={testingBtnClassName}
                onClick={() => {
                  void handleSubmit();
                }}
                disabled={!taskStarted || stepResult.status === "submitted" || isLoading || isSubmitting}
              >
                Submit
              </button>
            </>
          }
        />

        <div className="h-full min-h-0" style={{ display: "grid", gridTemplateColumns: "56px 1fr" }}>
          <div className="border-r border-white/10 p-2">
            <TestingMeasuringToolbar
              toolGroupId={MEASURING_VOLUME_TOOLGROUP.toolGroupId}
              requiredToolKey=""
              onResetAll={onResetAll}
              onUndoLast={() => {}}
              canUndo={false}
              disabled={!taskStarted}
            />
          </div>

          <div className="h-full min-h-0">
            <TestingViewer
              imageIds={imageIds}
              activeToolset={toolset}
              interactionLocked={!taskStarted}
              lockMessage="Start the task to enable viewer interaction."
              resetSignal={viewerResetSignal}
              onViewportInfo={(info) => {
                if (info.renderingEngineId) setRenderingEngineId(info.renderingEngineId);
              }}
              onViewportActivated={(viewportId?: string) => {
                setActiveViewportId(viewportId);
              }}
            />
          </div>
        </div>
      </div>
    </>
  );
}
