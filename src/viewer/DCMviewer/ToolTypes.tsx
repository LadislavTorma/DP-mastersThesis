import type { ReactNode } from "react";

import type { ToolConfiguration } from "@cornerstonejs/tools/types";

export type ToolKey =
    | "AdvancedMagnify"
    | "AnnotationDisplayTool"
    | "AnnotationTool"
    | "ArrowAnnotate"
    | "Bidirectional"
    | "Brush"
    | "CircleROIStartEndThreshold"
    | "CircleROI"
    | "CircleScissor"
    | "CobbAngle"
    | "Crosshairs"
    | "DragProbe"
    | "ETDRSGrid"
    | "EllipticalROI"
    | "Eraser"
    | "Height"
    | "KeyImage"
    | "Length"
    | "LivewireContourSegmentationTool"
    | "LivewireContour"
    | "MIPJumpToClickTool"
    | "Magnify"
    | "MprLines"
    | "OrientationMarker"
    | "OverlayGrid"
    | "PaintFill"
    | "Pan"
    | "PlanarFreehandContourSegmentationTool"
    | "PlanarFreehandROI"
    | "PlanarRotate"
    | "Probe"
    | "RectangleROIStartEndThreshold"
    | "RectangleROIThreshold"
    | "RectangleROI"
    | "RectangleScissor"
    | "ReferenceCursors"
    | "ReferenceLines"
    | "ScaleOverlay"
    | "SculptorTool"
    | "SegmentSelectTool"
    | "SegmentationIntersection"
    | "SphereScissor"
    | "SplineContourSegmentationTool"
    | "SplineROI"
    | "StackScroll"
    | "TrackballRotate"
    | "UltrasoundDirectionalTool"
    | "VideoRedaction"
    | "VolumeRotateMouseWheel"
    | "WindowLevelRegion"
    | "WindowLevel"
    | "SphereBrush"
    | "Zoom";


export type ParentToolKey = "Brush";

export interface Tool {
    key: ToolKey | ParentToolKey;
    label: string | ReactNode;
    options?: ToolConfiguration;
    tooltype?: "active" | "passive" | "enabled" | "disabled";
    parentTool?: ParentToolKey;
}

export interface ToolGroupInit {
    toolGroupId: string;
    tools: Tool[];
}
