import { ZoomTool } from "@cornerstonejs/tools";
import { getEnabledElement } from "@cornerstonejs/core";
import { vec3 } from "gl-matrix";

export default class Zoom extends ZoomTool {
  mouseWheelCallback(evt: any) {
    const element = evt?.detail?.element;
    if (!element) return;

    const enabledElement = getEnabledElement(element);
    if (!enabledElement) return;

    const viewport = (enabledElement as any).viewport;
    if (!viewport) return;

    const camera = viewport.getCamera?.();
    if (!camera) return;

    if (camera.parallelProjection) {
      this.scroll(evt, viewport, camera);
      viewport.render?.();
    }
  }

  scroll(evt: any, viewport: any, camera: any) {
    const element = evt?.detail?.element;
    if (!element) return;

    const deltaY = evt?.detail?.detail?.deltaY ?? 0;
    const size = [element.clientWidth, element.clientHeight];

    const { parallelScale, focalPoint, position } = camera;
    const zoomScale = 5 / (size[1] || 1);
    const k = deltaY * zoomScale * (this.configuration.invert ? -1 : 1);
    const parallelScaleToSet = (1.0 - k) * parallelScale;

    let focalPointToSet = focalPoint;
    let positionToSet = position;

    if (!this.configuration.zoomToCenter) {
      const distanceToCanvasCenter = vec3.distance(focalPoint, this.initialMousePosWorld);
      positionToSet = vec3.scaleAndAdd(vec3.create(), position, this.dirVec, -distanceToCanvasCenter * k);
      focalPointToSet = vec3.scaleAndAdd(vec3.create(), focalPoint, this.dirVec, -distanceToCanvasCenter * k);
    }

    const imageData = viewport.getImageData?.();
    let spacing = [1, 1, 1];
    if (imageData?.spacing) spacing = imageData.spacing;

    const { minZoomScale, maxZoomScale } = this.configuration;
    const t = element.clientHeight * spacing[1] * 0.5;
    const scale = t / parallelScaleToSet;

    let cappedParallelScale = parallelScaleToSet;
    let thresholdExceeded = false;

    if (imageData) {
      if (scale < minZoomScale) {
        cappedParallelScale = t / minZoomScale;
        thresholdExceeded = true;
      } else if (scale >= maxZoomScale) {
        cappedParallelScale = t / maxZoomScale;
        thresholdExceeded = true;
      }
    }

    if (thresholdExceeded) return;

    viewport.setCamera?.({
      parallelScale: cappedParallelScale,
      focalPoint: focalPointToSet,
      position: positionToSet,
    });
  }
}
