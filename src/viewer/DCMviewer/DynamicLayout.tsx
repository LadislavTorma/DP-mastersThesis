import React, { useEffect } from "react";
import { Enums } from "@cornerstonejs/core";

import Viewport from "../DCMviewer/Viewport";
import { onResize } from "../DCMviewer/resizeUtils";
import type { ViewportConfig } from "../DCMviewer/ViewportLayoutTypes";

import "./DynamicLayout.css";

interface DynamicLayoutProps {
  viewports: ViewportConfig[];
  renderingEngineId: string;
  imageIds: string[];
  volumeId?: string;
  showCineButtons?: boolean;

  // This preset is applied only to the VOLUME_3D viewport.
  volume3dPresetId?: string;

  stackStartIndex?: number;

  // Used by Toolbar cine to know which viewport the user last interacted with.
  onViewportActivated?: (viewportId: string, element: HTMLDivElement) => void;
}

const DynamicLayout: React.FC<DynamicLayoutProps> = ({
  viewports,
  renderingEngineId,
  imageIds,
  volumeId,
  showCineButtons = false,
  volume3dPresetId,
  stackStartIndex,
  onViewportActivated,
}) => {
  useEffect(() => {
    onResize();
  }, [viewports, renderingEngineId]);

  return (
    <div className="viewerGrid" style={{ width: "100%", height: "100%", minHeight: 0 }}>
      {viewports.map((item) => {
        const itemStyle: React.CSSProperties = {
          gridColumn: `${item.x + 1} / span ${item.w}`,
          gridRow: `${item.y + 1} / span ${item.h}`,
          boxSizing: "border-box",
          width: "100%",
          height: "100%",
          minHeight: 0,
          minWidth: 0,
          overflow: "hidden",
        };

        const isStack = item.viewportType === Enums.ViewportType.STACK;
        const isVolume3d = item.viewportType === Enums.ViewportType.VOLUME_3D;

        const presetForThisViewport = isVolume3d ? (volume3dPresetId ?? item.presetId) : item.presetId;

        return (
          <div key={item.id} style={itemStyle}>
            <Viewport
              viewportId={item.id}
              viewportType={item.viewportType}
              defaultOptions={{ orientation: item.orientation }}
              toolGroupId={item.toolGroup}
              renderingEngineId={renderingEngineId}
              imageIds={imageIds}
              volumeId={volumeId}
              presetId={presetForThisViewport}
              imageIndex={isStack ? stackStartIndex : undefined}
              showCineButtons={showCineButtons}
              onActivated={onViewportActivated}
            />
          </div>
        );
      })}
    </div>
  );
};

export default DynamicLayout;
