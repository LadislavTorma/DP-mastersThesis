import "./ViewportOverlay.css";

interface Props {
  viewportId: string;
  viewportType: string;
}

export const ViewportOverlay = ({ viewportId: _viewportId, viewportType: _viewportType }: Props) => {
  return <div className="viewportOverlay" />;
};
