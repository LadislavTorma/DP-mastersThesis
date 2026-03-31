import "./ViewportOverlay.css";

interface Props {
  viewportId: string;
  viewportType: string;
}

type LegendItem = {
  label: string;
  className: string;
};

const getOverlayConfig = (viewportId: string) => {
  if (viewportId === "CT_AXIAL") {
    return {
      title: "AXIAL",
      titleClassName: "isAx",
      items: [
        { label: "SAG line", className: "isSag" },
        { label: "COR line", className: "isCor" },
      ] as LegendItem[],
    };
  }

  if (viewportId === "CT_SAGITTAL") {
    return {
      title: "SAGITTAL",
      titleClassName: "isSag",
      items: [
        { label: "AX line", className: "isAx" },
        { label: "COR line", className: "isCor" },
      ] as LegendItem[],
    };
  }

  if (viewportId === "CT_CORONAL") {
    return {
      title: "CORONAL",
      titleClassName: "isCor",
      items: [
        { label: "AX line", className: "isAx" },
        { label: "SAG line", className: "isSag" },
      ] as LegendItem[],
    };
  }

  if (viewportId === "VOLUME_3D") {
    return {
      title: "3D ORIENTATION",
      titleClassName: "is3d",
      items: [] as LegendItem[],
    };
  }

  return null;
};

export const ViewportOverlay = ({ viewportId, viewportType: _viewportType }: Props) => {
  const config = getOverlayConfig(viewportId);
  if (!config) return <div className="viewportOverlay" />;

  return (
    <div className="viewportOverlay">
      <div className={`viewportOverlayTitle ${config.titleClassName}`}>{config.title}</div>

      {config.items.length ? (
        <div className="viewportOverlayLegend">
          {config.items.map((item) => (
            <div key={item.label} className="viewportOverlayLegendRow">
              <span className={`legendDot ${item.className}`} />
              <span>{item.label}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
};
