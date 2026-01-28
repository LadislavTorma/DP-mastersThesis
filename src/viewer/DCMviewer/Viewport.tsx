import { useEffect, useRef, useState, type ReactNode } from "react";

import {
  Enums,
  getRenderingEngine,
  RenderingEngine,
  setVolumesForViewports,
  volumeLoader,
} from "@cornerstonejs/core";
import type { Types } from "@cornerstonejs/core";
import { ToolGroupManager, utilities, segmentation } from "@cornerstonejs/tools";
import { Enums as csToolsEnums } from "@cornerstonejs/tools";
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

  const [playCine, setPlayCine] = useState<boolean>(false);
  const [cineFps, setCineFps] = useState<number>(24);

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

      // Segmentation (labelmap) pre Brush/Eraser: vytvoríme derived labelmap volume + zaregistrujeme
      // segmentation do state a pridáme reprezentáciu do viewportu.
      try {
        const segmentationId = `seg_${String(volumeId).replace(/[^a-zA-Z0-9_-]/g, "_")}`;

        const existing = segmentation.state.getSegmentation(segmentationId);
        if (!existing) {
          // Nepoužívame createLabelmapVolumeForViewport (je "VolumeViewport"-only a padá na ORTHOGRAPHIC).
          // Namiesto toho vytvoríme derived labelmap volume priamo z referenčného volumeId.
          try {
            const maybePromise = volumeLoader.createAndCacheDerivedLabelmapVolume(volumeId, {
              volumeId: segmentationId,
            });
            await Promise.resolve(maybePromise as any);
          } catch {
            // Ak už existuje v cache, pokračujeme ďalej.
          }

          segmentation.addSegmentations(
            [
              {
                segmentationId,
                representation: {
                  type: csToolsEnums.SegmentationRepresentations.Labelmap,
                  data: { volumeId: segmentationId },
                },
              },
            ],
            true
          );
        }

        const reps = segmentation.state.getSegmentationRepresentations(viewportId, {
          segmentationId,
        });

        if (!reps || reps.length === 0) {
          segmentation.addLabelmapRepresentationToViewport(viewportId, [{ segmentationId }]);
        }
      } catch (e) {
        console.warn("Segmentation init failed", e);
      }

      if (presetId) setPreset(presetId, renderingEngineId);

      if (viewportType === Enums.ViewportType.ORTHOGRAPHIC && imageIndex !== undefined) {
        updateSliceInVolume(viewportId, renderingEngine);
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

      utilities.stackPrefetch.enable(viewport.element);

      viewport.render();
    } catch (error) {
      console.error("Error loading stack to viewport:", error);
    }
  };

  const setPreset = (preset: string, engineId: string) => {
    const renderingEngine = getRenderingEngine(engineId);
    if (!renderingEngine) return;

    const viewport = renderingEngine.getViewport(viewportId);
    if (!viewport) return;

    // Cornerstone preset API je často typed cez any
    (viewport as any).setProperties?.({ preset });
  };

  const updateSliceInVolume = (vpId: string, renderingEngine: RenderingEngine) => {
    if (imageIndex === undefined) return;
    if (!volumeId) return;

    const viewport = renderingEngine.getViewport(vpId) as Types.IVolumeViewport | undefined;
    if (!viewport) return;

    const currentIndex = viewport.getCurrentImageIdIndex?.();
    if (typeof currentIndex !== "number") return;

    const delta = imageIndex - currentIndex;

    scrollVolume(viewport, volumeId, delta, false);

    viewport.render();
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
        renderingEngine.disableElement(viewportId);
      } catch {
        // ignore
      }
      if (toolGroup) {
        try {
          toolGroup.removeViewports(renderingEngineId, viewportId);
        } catch {
          // ignore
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
      Promise.resolve(maybePromise).then(() => viewport.render()).catch(() => {});
    } catch {
      // ignore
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

      {viewportOverlay || <ViewportOverlay viewportType={viewportType} viewportId={viewportId} />}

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
