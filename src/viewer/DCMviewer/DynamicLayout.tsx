import React, { useEffect } from "react";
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
}

const DynamicLayout: React.FC<DynamicLayoutProps> = ({
  viewports,
  renderingEngineId,
  imageIds,
  volumeId,
  showCineButtons = false,
}) => {
  useEffect(() => {
    onResize();
  }, [viewports, renderingEngineId]);

  return (
    <div className="viewerGrid">
      {viewports.map((item) => {
        const itemStyle: React.CSSProperties = {
          gridColumn: `${item.x + 1} / span ${item.w}`,
          gridRow: `${item.y + 1} / span ${item.h}`,
          boxSizing: "border-box",
          height: "100%",
          minHeight: 0,
        };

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
              presetId={item.presetId}
              imageIndex={0}
              showCineButtons={showCineButtons}
            />
          </div>
        );
      })}
    </div>
  );
};

export default DynamicLayout;
