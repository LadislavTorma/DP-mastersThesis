import { useEffect, useRef, useState, type ReactNode } from "react";

import {
  Enums,
  getRenderingEngine,
  RenderingEngine,
  setVolumesForViewports,
  volumeLoader,
} from "@cornerstonejs/core";
import type { Types } from "@cornerstonejs/core";
import { ToolGroupManager, utilities } from "@cornerstonejs/tools";
import { scrollVolume } from "@cornerstonejs/core/utilities/scroll";

import { ViewportOverlay } from "./ViewportOverlay";
import "./Viewport.css";

import { FaPlay, FaPause } from "react-icons/fa";

interface Props {
  renderingEngineId: string;
  imageIds: string[];
  toolGroupId: string;
  volumeId?: string;
  viewportId: string;
  viewportType: Enums.ViewportType;
  defaultOptions?: Types.ViewportInputOptions;
  presetId?: string;
  viewportOverlay?: ReactNode;
  layout?: string;
  imageIndex?: number;
  showCineButtons?: boolean;
  onActivated?: (viewportId: string, element: HTMLDivElement) => void;
}

type VoiRange = { lower: number; upper: number };

const CT_PRESETS: Record<string, { wc: number; ww: number; voi: VoiRange }> = {
  "CT-Bone": {
    wc: 300,
    ww: 2000,
    voi: { lower: 300 - 2000 / 2, upper: 300 + 2000 / 2 },
  },
  "CT-Soft-Tissue": {
    wc: 40,
    ww: 400,
    voi: { lower: 40 - 400 / 2, upper: 40 + 400 / 2 },
  },
  "CT-Lung": {
    wc: -600,
    ww: 1500,
    voi: { lower: -600 - 1500 / 2, upper: -600 + 1500 / 2 },
  },
};

export default function Viewport({
  viewportId,
  viewportType,
  defaultOptions,
  toolGroupId,
  renderingEngineId,
  volumeId,
  imageIds,
  presetId,
  viewportOverlay,
  imageIndex,
  showCineButtons = false,
  onActivated,
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const defaultOptionsRef = useRef(defaultOptions);

  const [playCine, setPlayCine] = useState(false);
  const [cineFps, setCineFps] = useState(24);

  const applyPresetToViewport = (vp: any, preset: string) => {
    if (!vp || !preset) return;

    // 1) Skús natívny preset, ak ho vp podporuje
    try {
      vp.setProperties?.({ preset });
      return;
    } catch {
    }

    // 2) Fallback na VOI podľa mapy
    const p = CT_PRESETS[preset];
    if (!p) return;

    try {
      vp.setProperties?.({ voiRange: p.voi });
    } catch {
    }
  };

  const centerMprSlice = (renderingEngine: RenderingEngine) => {
    if (!volumeId) return;

    const vp = renderingEngine.getViewport(viewportId) as Types.IVolumeViewport | undefined;
    if (!vp) return;

    const getIds = (vp as any).getImageIds;
    const ids = typeof getIds === "function" ? (getIds.call(vp) as string[]) : undefined;

    const cur = vp.getCurrentImageIdIndex?.();
    if (!ids || !ids.length) return;
    if (typeof cur !== "number") return;

    const mid = Math.floor(ids.length / 2);
    const delta = mid - cur;

    if (delta !== 0) scrollVolume(vp, volumeId, delta, false);
    vp.render();
  };

  const loadVolumeToViewport = async (renderingEngine: RenderingEngine) => {
    if (!volumeId) {
      console.warn("Missing volumeId for volume viewport", { viewportId });
      return;
    }
    if (!imageIds || imageIds.length === 0) return;

    try {
      const volume = await volumeLoader.createAndCacheVolume(volumeId, { imageIds });
      await volume.load();

      await setVolumesForViewports(renderingEngine, [{ volumeId }], [viewportId]);

      const vp = renderingEngine.getViewport(viewportId) as any;
      if (vp) {
        vp.resetCamera?.();
        vp.render?.();
      }

      if (presetId && vp) {
        applyPresetToViewport(vp, presetId);
        vp.render?.();
      }

      if (viewportType === Enums.ViewportType.ORTHOGRAPHIC) {
        centerMprSlice(renderingEngine);
      }

      renderingEngine.renderViewports([viewportId]);
    } catch (error) {
      console.error("Error loading volume to viewport:", error);
    }
  };

  const loadStackToViewport = async (renderingEngine: RenderingEngine) => {
    if (!imageIds || imageIds.length === 0) return;

    try {
      const vp = renderingEngine.getStackViewport(viewportId);
      const idx = typeof imageIndex === "number" ? imageIndex : 0;

      const maybePromise = vp.setStack(imageIds, idx);
      await Promise.resolve(maybePromise);

      // Render aby bol image pripravený
      vp.render();

      // Fit to screen, rieši bodku
      vp.resetCamera();
      vp.render();

      if (presetId) {
        applyPresetToViewport(vp as any, presetId);
        vp.render();
      }

      utilities.stackPrefetch.enable(vp.element);
    } catch (error) {
      console.error("Error loading stack to viewport:", error);
    }
  };

  useEffect(() => {
    const elem = viewportRef.current;
    if (!elem) return;

    const viewportInput: Types.PublicViewportInput = {
      viewportId,
      type: viewportType,
      element: elem,
      defaultOptions: defaultOptionsRef.current,
    };

    const renderingEngine =
      getRenderingEngine(renderingEngineId) || new RenderingEngine(renderingEngineId);

    renderingEngine.enableElement(viewportInput);

    const toolGroup = ToolGroupManager.getToolGroup(toolGroupId);
    if (toolGroup) toolGroup.addViewport(viewportId, renderingEngineId);

    if (imageIds && imageIds.length > 0) {
      if (
        viewportType === Enums.ViewportType.ORTHOGRAPHIC ||
        viewportType === Enums.ViewportType.VOLUME_3D
      ) {
        void loadVolumeToViewport(renderingEngine);
      } else if (viewportType === Enums.ViewportType.STACK) {
        void loadStackToViewport(renderingEngine);
      }
    }

    return () => {
      try {
        utilities.cine.stopClip(elem);
      } catch {
      }

      try {
        renderingEngine.disableElement(viewportId);
      } catch {
      }

      if (toolGroup) {
        try {
          toolGroup.removeViewports(renderingEngineId, viewportId);
        } catch {
        }
      }
    };
  }, [
    renderingEngineId,
    viewportId,
    viewportType,
    toolGroupId,
    volumeId,
    imageIds,
    presetId,
    imageIndex,
  ]);

  const onChangeCinePlay = () => {
    setPlayCine((prev) => {
      const next = !prev;
      const elem = viewportRef.current;
      if (!elem) return prev;

      if (next) utilities.cine.playClip(elem, { framesPerSecond: cineFps });
      else utilities.cine.stopClip(elem);

      return next;
    });
  };

  const onChangeFps = (fps: number) => {
    if (!Number.isFinite(fps) || fps <= 0) return;
    setCineFps(fps);

    if (playCine) {
      const elem = viewportRef.current;
      if (!elem) return;
      utilities.cine.playClip(elem, { framesPerSecond: fps });
    }
  };

  return (
    <div
      className="viewport"
      onPointerDown={() => {
        const el = viewportRef.current;
        if (el) onActivated?.(viewportId, el);
      }}
    >
      <div ref={viewportRef} className="viewportCanvas" />

      {viewportOverlay || (
        <ViewportOverlay viewportType={viewportType} viewportId={viewportId} />
      )}

      {showCineButtons && viewportType !== Enums.ViewportType.VOLUME_3D && (
        <div className="cineContainer">
          <button type="button" onClick={onChangeCinePlay}>
            {playCine ? <FaPause /> : <FaPlay />}
          </button>

          <label>
            <input
              type="number"
              min={1}
              max={100}
              value={cineFps}
              onChange={(e) => onChangeFps(Number(e.target.value))}
            />
            <span>FPS</span>
          </label>
        </div>
      )}
    </div>
  );
}
