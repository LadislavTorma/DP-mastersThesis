import React, { useEffect } from "react";
import Viewport from "../DCMviewer/Viewport";
import { onResize } from "../DCMviewer/resizeUtils";
import type { ViewportConfig } from "../DCMviewer/ViewportLayoutTypes";
import { Enums } from "@cornerstonejs/core";

import "./DynamicLayout.css";

interface DynamicLayoutProps {
  viewports: ViewportConfig[];
  renderingEngineId: string;
  imageIds: string[];
  volumeId?: string;
  showCineButtons?: boolean;

  // nové
  presetId?: string;
  stackStartIndex?: number;
}

const DynamicLayout: React.FC<DynamicLayoutProps> = ({
  viewports,
  renderingEngineId,
  imageIds,
  volumeId,
  showCineButtons = false,
  presetId,
  stackStartIndex,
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
              presetId={item.presetId ?? presetId}
              imageIndex={isStack ? stackStartIndex : undefined}
              showCineButtons={showCineButtons}
            />
          </div>
        );
      })}
    </div>
  );
};

export default DynamicLayout;
