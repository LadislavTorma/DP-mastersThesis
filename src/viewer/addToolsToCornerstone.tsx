import {
  addTool,
  AdvancedMagnifyTool,
  AnnotationDisplayTool,
  AnnotationTool,
  ArrowAnnotateTool,
  BidirectionalTool,
  BrushTool,
  CircleROIStartEndThresholdTool,
  CircleROITool,
  CircleScissorsTool,
  CobbAngleTool,
  CrosshairsTool,
  DragProbeTool,
  ETDRSGridTool,
  EllipticalROITool,
  EraserTool,
  HeightTool,
  KeyImageTool,
  LengthTool,
  LivewireContourSegmentationTool,
  LivewireContourTool,
  MIPJumpToClickTool,
  MagnifyTool,
  OrientationMarkerTool,
  OverlayGridTool,
  PaintFillTool,
  PanTool,
  PlanarFreehandContourSegmentationTool,
  PlanarFreehandROITool,
  PlanarRotateTool,
  ProbeTool,
  RectangleROIStartEndThresholdTool,
  RectangleROIThresholdTool,
  RectangleROITool,
  RectangleScissorsTool,
  ReferenceCursors,
  ReferenceLinesTool,
  ScaleOverlayTool,
  SculptorTool,
  SegmentSelectTool,
  SegmentationIntersectionTool,
  SplineContourSegmentationTool,
  SplineROITool,
  SphereScissorsTool,
  StackScrollTool,
  TrackballRotateTool,
  UltrasoundDirectionalTool,
  VideoRedactionTool,
  VolumeRotateTool,
  WindowLevelRegionTool,
  WindowLevelTool,
} from "@cornerstonejs/tools";
import MprLinesTool from "../viewer/DCMviewer/MprLinesTool";
import Zoom from "../viewer/DCMviewer/Zoom";

export const addToolsToCornerstone = () => {
  addTool(AdvancedMagnifyTool);
  addTool(AnnotationDisplayTool);
  addTool(AnnotationTool);
  addTool(ArrowAnnotateTool);
  addTool(BidirectionalTool);
  addTool(BrushTool);
  addTool(CircleROIStartEndThresholdTool);
  addTool(CircleROITool);
  addTool(CircleScissorsTool);
  addTool(CobbAngleTool);
  addTool(CrosshairsTool);
  addTool(DragProbeTool);
  addTool(ETDRSGridTool);
  addTool(EllipticalROITool);
  addTool(EraserTool);
  addTool(HeightTool);
  addTool(KeyImageTool);
  addTool(LengthTool);
  addTool(LivewireContourSegmentationTool);
  addTool(LivewireContourTool);
  addTool(MIPJumpToClickTool);
  addTool(MagnifyTool);
  addTool(OrientationMarkerTool);
  addTool(OverlayGridTool);
  addTool(PaintFillTool);
  addTool(PanTool);
  addTool(PlanarFreehandContourSegmentationTool);
  addTool(PlanarFreehandROITool);
  addTool(PlanarRotateTool);
  addTool(ProbeTool);
  addTool(RectangleROIStartEndThresholdTool);
  addTool(RectangleROIThresholdTool);
  addTool(RectangleROITool);
  addTool(RectangleScissorsTool);
  addTool(ReferenceCursors);
  addTool(ReferenceLinesTool);
  addTool(ScaleOverlayTool);
  addTool(SculptorTool);
  addTool(SegmentSelectTool);
  addTool(SegmentationIntersectionTool);
  addTool(SplineContourSegmentationTool);
  addTool(SplineROITool);
  addTool(SphereScissorsTool);
  addTool(StackScrollTool);
  addTool(TrackballRotateTool);
  addTool(UltrasoundDirectionalTool);
  addTool(VideoRedactionTool);
  addTool(VolumeRotateTool);
  addTool(WindowLevelRegionTool);
  addTool(WindowLevelTool);

  // additional tools
  addTool(MprLinesTool);
  addTool(Zoom);

  return {
    AdvancedMagnifyTool: AdvancedMagnifyTool.toolName,
    AnnotationDisplayTool: AnnotationDisplayTool.toolName,
    AnnotationTool: AnnotationTool.toolName,
    ArrowAnnotateTool: ArrowAnnotateTool.toolName,
    BidirectionalTool: BidirectionalTool.toolName,
    BrushTool: BrushTool.toolName,
    CircleROIStartEndThresholdTool: CircleROIStartEndThresholdTool.toolName,
    CircleROITool: CircleROITool.toolName,
    CircleScissorsTool: CircleScissorsTool.toolName,
    CobbAngleTool: CobbAngleTool.toolName,
    CrosshairsTool: CrosshairsTool.toolName,
    DragProbeTool: DragProbeTool.toolName,
    ETDRSGridTool: ETDRSGridTool.toolName,
    EllipticalROITool: EllipticalROITool.toolName,
    EraserTool: EraserTool.toolName,
    HeightTool: HeightTool.toolName,
    KeyImageTool: KeyImageTool.toolName,
    LengthTool: LengthTool.toolName,
    LivewireContourSegmentationTool: LivewireContourSegmentationTool.toolName,
    LivewireContourTool: LivewireContourTool.toolName,
    MIPJumpToClickTool: MIPJumpToClickTool.toolName,
    MagnifyTool: MagnifyTool.toolName,
    OrientationMarkerTool: OrientationMarkerTool.toolName,
    OverlayGridTool: OverlayGridTool.toolName,
    PaintFillTool: PaintFillTool.toolName,
    PanTool: PanTool.toolName,
    PlanarFreehandContourSegmentationTool:
      PlanarFreehandContourSegmentationTool.toolName,
    PlanarFreehandROITool: PlanarFreehandROITool.toolName,
    PlanarRotateTool: PlanarRotateTool.toolName,
    ProbeTool: ProbeTool.toolName,
    RectangleROIStartEndThresholdTool:
      RectangleROIStartEndThresholdTool.toolName,
    RectangleROIThresholdTool: RectangleROIThresholdTool.toolName,
    RectangleROITool: RectangleROITool.toolName,
    RectangleScissorsTool: RectangleScissorsTool.toolName,
    ReferenceCursors: ReferenceCursors.toolName,
    ReferenceLinesTool: ReferenceLinesTool.toolName,
    ScaleOverlayTool: ScaleOverlayTool.toolName,
    SculptorTool: SculptorTool.toolName,
    SegmentSelectTool: SegmentSelectTool.toolName,
    SegmentationIntersectionTool: SegmentationIntersectionTool.toolName,
    SplineContourSegmentationTool: SplineContourSegmentationTool.toolName,
    SplineROITool: SplineROITool.toolName,
    SphereScissorsTool: SphereScissorsTool.toolName,
    StackScrollTool: StackScrollTool.toolName,
    TrackballRotateTool: TrackballRotateTool.toolName,
    UltrasoundDirectionalTool: UltrasoundDirectionalTool.toolName,
    VideoRedactionTool: VideoRedactionTool.toolName,
    VolumeRotateTool: VolumeRotateTool.toolName,
    WindowLevelRegionTool: WindowLevelRegionTool.toolName,
    WindowLevelTool: WindowLevelTool.toolName,

    MprLinesTool: MprLinesTool.toolName,
    Zoom: Zoom.toolName,
  };
};
