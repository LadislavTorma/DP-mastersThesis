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
}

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
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null);

  const [playCine, setPlayCine] = useState(false);
  const [cineFps, setCineFps] = useState(24);

  const setPreset = (preset: string, engineId: string) => {
    const renderingEngine = getRenderingEngine(engineId);
    if (!renderingEngine) return;

    const viewport = renderingEngine.getViewport(viewportId);
    if (!viewport) return;

    (viewport as any).setProperties?.({ preset });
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

      const vp = renderingEngine.getViewport(viewportId) as Types.IVolumeViewport | undefined;
      if (vp) {
        vp.resetCamera();
        vp.render();
      }

      if (presetId) setPreset(presetId, renderingEngineId);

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
      const viewport = renderingEngine.getStackViewport(viewportId);
      const idx = typeof imageIndex === "number" ? imageIndex : 0;

      const maybePromise = viewport.setStack(imageIds, idx);
      await Promise.resolve(maybePromise);

      // Dôležité. Najprv render, aby sa imageData naozaj chytila
      viewport.render();

      // Potom fit to screen. Toto rieši “maličkú bodku”
      viewport.resetCamera();

      // Render znova po resete kamery
      viewport.render();

      utilities.stackPrefetch.enable(viewport.element);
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
      defaultOptions,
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
    defaultOptions,
  ]);

  useEffect(() => {
    if (viewportType !== Enums.ViewportType.STACK) return;
    if (!imageIds || imageIds.length === 0) return;
    if (imageIndex === undefined) return;

    const renderingEngine = getRenderingEngine(renderingEngineId);
    if (!renderingEngine) return;

    try {
      const viewport = renderingEngine.getStackViewport(viewportId);

      const fn = (viewport as any).setImageIdIndex;
      if (typeof fn === "function") {
        fn.call(viewport, imageIndex);
        viewport.render();
        return;
      }

      const maybePromise = viewport.setStack(imageIds, imageIndex);
      Promise.resolve(maybePromise)
        .then(() => viewport.render())
        .catch(() => {});
    } catch {
    }
  }, [imageIndex, imageIds, renderingEngineId, viewportId, viewportType]);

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
    <div className="viewport">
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
