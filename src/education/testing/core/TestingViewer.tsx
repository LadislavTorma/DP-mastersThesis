import { useEffect, useMemo, useRef, useState } from "react";
import * as csCore from "@cornerstonejs/core";
import * as csTools from "@cornerstonejs/tools";
import { eventTarget } from "@cornerstonejs/core";

import DynamicLayout from "../../../viewer/DCMviewer/DynamicLayout";

export type TestingToolset<TCandidate = unknown> = {
  renderingEngineId: string;
  volumeId: string;
  viewports: any[];
  ensureToolGroups: () => void;
  extractCandidate: (detail: unknown) => TCandidate | null;
};

export type TestingViewerProps<TCandidate = unknown> = {
  imageIds: string[];
  activeToolset: TestingToolset<TCandidate>;
  onMeasurementChange?: (candidate: TCandidate) => void;
  onViewportInfo?: (info: { viewportId?: string; orientation?: string; renderingEngineId?: string }) => void;
  onViewportActivated?: (viewportId?: string) => void;
  resetSignal?: number;
  interactionLocked?: boolean;
  lockMessage?: string;
};

export default function TestingViewer<TCandidate = unknown>({
  imageIds,
  activeToolset,
  onMeasurementChange,
  onViewportInfo,
  onViewportActivated,
  resetSignal,
  interactionLocked = false,
  lockMessage = "Click Start task to unlock the viewer.",
}: TestingViewerProps<TCandidate>) {
  const toolGroupsCreatedRef = useRef(false);
  const lastViewportIdRef = useRef<string | undefined>(undefined);
  const [engineNonce, setEngineNonce] = useState(0);
  const [toolGroupsReady, setToolGroupsReady] = useState(false);
  const [viewerError, setViewerError] = useState<string | null>(null);

  const renderingEngineId = useMemo(() => {
    return `${activeToolset.renderingEngineId}__testing__${engineNonce}`;
  }, [activeToolset.renderingEngineId, engineNonce]);

  const imageKey = useMemo(() => {
    const first = imageIds[0] ?? "";
    const last = imageIds.length ? imageIds[imageIds.length - 1] : "";
    return `${imageIds.length}|${first}|${last}`;
  }, [imageIds]);

  const toolGroupIds = useMemo(() => {
    const ids = new Set<string>();
    for (const vp of activeToolset.viewports ?? []) {
      const tg = (vp as any)?.toolGroup;
      if (typeof tg === "string" && tg) ids.add(tg);
    }
    return Array.from(ids);
  }, [activeToolset.viewports]);

  const disposeViewer = (engineId: string) => {
    // 1) Clear annotations/toolstate (best-effort; API differs across csTools versions)
    try {
      (csTools as any)?.annotation?.state?.removeAllAnnotations?.();
    } catch {
      // ignore
    }

    // 1b) Destroy toolgroups so tools re-init (MPR lines / 3D overlays rely on onSetToolActive/onSetToolEnabled)
    try {
      const mgr = (csTools as any)?.ToolGroupManager;
      const destroy = mgr?.destroyToolGroup?.bind(mgr);
      if (typeof destroy === "function") {
        for (const id of toolGroupIds) {
          try {
            destroy(id);
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // ignore
    }

    // 2) Destroy rendering engine (best-effort)
    try {
      const re = (csCore as any).getRenderingEngine?.(engineId);
      if (re?.destroy) {
        // Defer a bit so child viewports can run their cleanup first.
        setTimeout(() => {
          try {
            re.destroy();
          } catch {
            // ignore
          }
        }, 0);
      }
    } catch {
      // ignore
    }

    // 3) Purge caches (best-effort)
    try {
      (csCore as any)?.cache?.purgeCache?.();
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (resetSignal === undefined) return;
    toolGroupsCreatedRef.current = false;
    setToolGroupsReady(false);
    setViewerError(null);
    disposeViewer(renderingEngineId);
    setEngineNonce((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetSignal]);

  useEffect(() => {
    return () => {
      disposeViewer(renderingEngineId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderingEngineId]);

  useEffect(() => {
    if (!imageIds.length) {
      toolGroupsCreatedRef.current = false;
      setToolGroupsReady(false);
      return;
    }

    // Make sure tool groups exist BEFORE viewports mount, otherwise Viewport.tsx won't addViewport.
    // We gate DynamicLayout rendering on toolGroupsReady.
    if (toolGroupsReady) return;

    try {
      activeToolset.ensureToolGroups();
      toolGroupsCreatedRef.current = true;
      setToolGroupsReady(true);
      setViewerError(null);
    } catch (e: any) {
      setViewerError(e?.message ?? "Viewer init failed");
      setToolGroupsReady(false);
    }
  }, [activeToolset, imageKey, renderingEngineId, toolGroupsReady, imageIds.length]);

  useEffect(() => {
    onViewportInfo?.({ renderingEngineId });
  }, [onViewportInfo, renderingEngineId]);

  useEffect(() => {
    const eventName =
      (csTools as any)?.Enums?.Events?.ANNOTATION_COMPLETED ??
      (csTools as any)?.Events?.ANNOTATION_COMPLETED ??
      "CORNERSTONE_TOOLS_ANNOTATION_COMPLETED";

    const handler = (evt: Event) => {
      const detail = (evt as any).detail;
      const viewportId = detail?.viewportId ?? lastViewportIdRef.current;
      const enriched = viewportId ? { ...detail, viewportId } : detail;
      const c = activeToolset.extractCandidate(enriched);
      if (!c) return;
      onMeasurementChange?.(c);
    };

    eventTarget.addEventListener(eventName, handler);
    return () => eventTarget.removeEventListener(eventName, handler);
  }, [activeToolset, onMeasurementChange]);

  if (!imageIds.length) {
    return (
      <div className="h-full flex items-center justify-center text-sm text-zinc-400">
        Najprv načítaj dataset alebo nahraj vlastné DICOM súbory.
      </div>
    );
  }

  if (viewerError) {
    return (
      <div className="h-full flex items-center justify-center text-sm text-red-200">
        {viewerError}
      </div>
    );
  }

  if (!toolGroupsReady) {
    return (
      <div className="h-full flex items-center justify-center text-sm text-zinc-400">
        Inicializujem nástroje…
      </div>
    );
  }

  return (
    <div className="relative h-full min-h-0">
      <div className={interactionLocked ? "h-full min-h-0 pointer-events-none select-none" : "h-full min-h-0"}>
        <DynamicLayout
          renderingEngineId={renderingEngineId}
          volumeId={activeToolset.volumeId}
          imageIds={imageIds}
          viewports={activeToolset.viewports as any}
          onViewportActivated={(viewportId) => {
            lastViewportIdRef.current = viewportId;
            onViewportActivated?.(viewportId);
          }}
        />
      </div>

      {interactionLocked ? (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/45 backdrop-blur-[1px]">
          <div className="mx-6 max-w-md rounded-2xl border border-white/10 bg-zinc-950/90 px-5 py-4 text-center shadow-xl shadow-black/30">
            <div className="text-sm font-semibold text-zinc-100">Viewer locked</div>
            <div className="mt-2 text-sm leading-relaxed text-zinc-300">{lockMessage}</div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
