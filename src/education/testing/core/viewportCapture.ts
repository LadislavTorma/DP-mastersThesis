import { getRenderingEngine } from "@cornerstonejs/core";

async function drawSvgToCanvas(
  ctx: CanvasRenderingContext2D,
  svg: SVGSVGElement,
  width: number,
  height: number
) {
  try {
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("width", String(width));
    clone.setAttribute("height", String(height));
    if (!clone.getAttribute("viewBox")) {
      clone.setAttribute("viewBox", `0 0 ${width} ${height}`);
    }

    const data = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([data], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);

    await new Promise<void>((resolve) => {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, width, height);
        URL.revokeObjectURL(url);
        resolve();
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve();
      };
      img.src = url;
    });
  } catch {
    // ignore
  }
}

export async function captureViewportCanvas(options: {
  renderingEngineId?: string;
  fallbackRenderingEngineId: string;
  viewportId: string;
  includeSvgOverlays?: boolean;
}): Promise<HTMLCanvasElement | null> {
  try {
    const engine = getRenderingEngine(
      options.renderingEngineId ?? options.fallbackRenderingEngineId
    );
    if (!engine) return null;

    const vp: any = engine.getViewport(options.viewportId);
    if (!vp) return null;

    const element: HTMLElement | null = vp?.element ?? null;
    const canvases = element ? Array.from(element.querySelectorAll("canvas")) : [];
    const baseCanvas: HTMLCanvasElement | null =
      canvases[0] ?? vp?.canvas ?? vp?.getCanvas?.() ?? element?.querySelector?.("canvas") ?? null;
    if (!baseCanvas) return null;

    const canvas = document.createElement("canvas");
    canvas.width = baseCanvas.width;
    canvas.height = baseCanvas.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    if (canvases.length) {
      canvases.forEach((layer) => {
        try {
          if (layer.width === canvas.width && layer.height === canvas.height) {
            ctx.drawImage(layer, 0, 0);
          } else {
            ctx.drawImage(layer, 0, 0, canvas.width, canvas.height);
          }
        } catch {
          // ignore
        }
      });
    } else {
      ctx.drawImage(baseCanvas, 0, 0);
    }

    if (options.includeSvgOverlays && element) {
      const svgs = Array.from(element.querySelectorAll("svg")) as SVGSVGElement[];
      for (const svg of svgs) {
        // eslint-disable-next-line no-await-in-loop
        await drawSvgToCanvas(ctx, svg, canvas.width, canvas.height);
      }
    }

    return canvas;
  } catch {
    return null;
  }
}

export async function captureViewportPngDataUrl(options: {
  renderingEngineId?: string;
  fallbackRenderingEngineId: string;
  viewportId: string;
  includeSvgOverlays?: boolean;
}): Promise<string | null> {
  const canvas = await captureViewportCanvas(options);
  return canvas ? canvas.toDataURL("image/png") : null;
}