import { MouseBindings, KeyboardBindings } from "@cornerstonejs/tools/enums";
import type { Tool } from "../DCMviewer/ToolTypes";

import { getRenderingEngine } from "@cornerstonejs/core";
import { OrientationAxis } from "@cornerstonejs/core/enums";

const colorsByOrientation: Record<string, string> = {
  axial: "rgb(191,33,47)",
  sagittal: "rgb(0,111,60)",
  coronal: "rgb(38,75,150)",
};

const normalizeOrientationKey = (
  orientation: OrientationAxis | string | undefined
): keyof typeof colorsByOrientation | undefined => {
  if (orientation === OrientationAxis.AXIAL || orientation === "AXIAL" || orientation === "axial") {
    return "axial";
  }
  if (
    orientation === OrientationAxis.SAGITTAL ||
    orientation === "SAGITTAL" ||
    orientation === "sagittal"
  ) {
    return "sagittal";
  }
  if (
    orientation === OrientationAxis.CORONAL ||
    orientation === "CORONAL" ||
    orientation === "coronal"
  ) {
    return "coronal";
  }
  return undefined;
};

export const volume3dViewportTools: Tool[] = [
  {
    key: "Zoom",
    label: "Zoom",
    tooltype: "active",
    options: {
      bindings: [
        {
          mouseButton: MouseBindings.Wheel,
          modifierKey: KeyboardBindings.Ctrl,
        },
      ],
    },
  },
  {
    key: "Pan",
    label: "Pan",
    tooltype: "active",
    options: { bindings: [{ mouseButton: MouseBindings.Auxiliary }] },
  },
  {
    key: "TrackballRotate",
    label: "3D Rotate",
    tooltype: "active",
    options: { bindings: [{ mouseButton: MouseBindings.Primary }] },
  },
  {
    key: "WindowLevel",
    label: "Contrast",
    tooltype: "active",
    options: { bindings: [{ mouseButton: MouseBindings.Secondary }] },
  },
];

export const volumeViewportTools: Tool[] = [
  {
    key: "Zoom",
    label: "Zoom",
    tooltype: "active",
    options: {
      bindings: [
        {
          mouseButton: MouseBindings.Wheel,
          modifierKey: KeyboardBindings.Ctrl,
        },
      ],
    },
  },
  {
    key: "Pan",
    label: "Pan",
    tooltype: "active",
    options: {
      bindings: [
        {
          mouseButton: MouseBindings.Auxiliary,
        },
      ],
    },
  },
  {
    key: "WindowLevel",
    label: "Contrast",
    tooltype: "active",
    options: { bindings: [{ mouseButton: MouseBindings.Secondary }] },
  },
  {
    key: "MprLines",
    label: "Mpr Lines",
    tooltype: "active",
    options: {
      // Nechávame Primary pre Brush; MPR lines ovládanie dáme na Shift+Primary.
      bindings: [
        {
          mouseButton: MouseBindings.Primary,
          modifierKey: KeyboardBindings.Shift,
        },
      ],
      viewportIndicators: true,
      viewportIndicatorsConfig: {
        circleRadius: 5,
        xOffset: 0.95,
        yOffset: 0.05,
      },
      autoPan: {
        enabled: false,
        panSize: 10,
      },
      getReferenceLineColor(
        viewportId: string,
        renderingEngineId: string
      ): string {
        const renderingEngine = getRenderingEngine(renderingEngineId);
        if (!renderingEngine) {
          console.warn(`Rendering engine ${renderingEngineId} not found`);
          return undefined as unknown as string;
        }
        const viewport = renderingEngine.getViewport(viewportId);

        const orientation = (viewport as any)?.options?.orientation as
          | OrientationAxis
          | string
          | undefined;

        const orientationKey = normalizeOrientationKey(orientation);
        return (orientationKey && colorsByOrientation[orientationKey]) ?? (undefined as unknown as string);
      },
    },
  },
  {
    key: "SphereBrush",
    label: "Brush",
    parentTool: "Brush",
    tooltype: "active",
    options: {
      bindings: [{ mouseButton: MouseBindings.Primary }],
      activeStrategy: "FILL_INSIDE_CIRCLE",
    },
  },
  {
    key: "Eraser",
    label: "Eraser",
    tooltype: "active",
    options: {
      bindings: [
        {
          mouseButton: MouseBindings.Primary,
          modifierKey: KeyboardBindings.Alt,
        },
      ],
    },
  },
];

export const stackViewportTools: Tool[] = [
  {
    key: "Zoom",
    label: "Zoom",
    tooltype: "active",
    options: {
      bindings: [
        {
          mouseButton: MouseBindings.Primary,
          modifierKey: KeyboardBindings.Shift,
        },
      ],
    },
  },
  {
    key: "Pan",
    label: "Pan",
    tooltype: "active",
    options: { bindings: [{ mouseButton: MouseBindings.Primary }] },
  },
  {
    key: "WindowLevel",
    label: "Contrast",
    tooltype: "active",
    options: { bindings: [{ mouseButton: MouseBindings.Secondary }] },
  },
  {
    key: "StackScroll",
    label: "",
    tooltype: "active",
    options: { bindings: [{ mouseButton: MouseBindings.Wheel }] },
  },
];
