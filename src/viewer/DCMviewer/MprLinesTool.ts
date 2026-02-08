import {
  getEnabledElement,
  getEnabledElementByViewportId,
  utilities as csUtils,
  Enums,
} from "@cornerstonejs/core";
import type {
  Types as csCoreTypes,
  Viewport,
  VolumeViewport,
} from "@cornerstonejs/core";
import {
  CrosshairsTool,
  drawing,
  utilities,
  Types as csToolTypes,
} from "@cornerstonejs/tools";

import vtkMath from "@kitware/vtk.js/Common/Core/Math";
import vtkMatrixBuilder from "@kitware/vtk.js/Common/Core/MatrixBuilder";
import { vec2, vec3 } from "gl-matrix";

import vtkActor from "@kitware/vtk.js/Rendering/Core/Actor";
import vtkLineSource from "@kitware/vtk.js/Filters/Sources/LineSource";
import vtkMapper from "@kitware/vtk.js/Rendering/Core/Mapper";
import type { Vector3 } from "@kitware/vtk.js/types";
import { rotationMatrix } from "mathjs";
import type { Point2 } from "@cornerstonejs/core/types";

const PROXIMITY = 30;

const COLORS = {
  axial: [191, 33, 47], // red
  sagittal: [0, 111, 60], // green
  coronal: [38, 75, 150], // blue
  outline: [255, 255, 255],
} satisfies Record<string, [number, number, number]>;

const toOrientationKey = (
  orientation: string | number | undefined
): keyof typeof COLORS | undefined => {
  if (orientation === undefined || orientation === null) return undefined;

  if (orientation === Enums.OrientationAxis.AXIAL) return "axial";
  if (orientation === Enums.OrientationAxis.SAGITTAL) return "sagittal";
  if (orientation === Enums.OrientationAxis.CORONAL) return "coronal";

  const key = String(orientation).toLowerCase();
  if (key.includes("axial")) return "axial";
  if (key.includes("sagittal")) return "sagittal";
  if (key.includes("coronal")) return "coronal";
  return undefined;
};

const getViewportColorFallback = (viewport: any): string | undefined => {
  const id = String(viewport?.id ?? "").toLowerCase();
  if (id.includes("axial")) return "rgb(191, 33, 47)";
  if (id.includes("sagittal")) return "rgb(0, 111, 60)";
  if (id.includes("coronal")) return "rgb(38, 75, 150)";

  const orientation = viewport?.options?.orientation;
  const key = toOrientationKey(orientation);
  if (!key) return undefined;
  const rgb = COLORS[key];
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
};

const OPERATION = {
  DRAG: 1,
  ROTATE: 2,
  SLAB: 3,
};

const VOLUME_VIEWPORT_ID = "VOLUME_3D";

const EMPTY = {
  axial: {
    mid: null,
    left: null,
    right: null,
    top: null,
    bottom: null,
  },
  sagittal: {
    mid: null,
    left: null,
    right: null,
    top: null,
    bottom: null,
  },
  coronal: {
    mid: null,
    left: null,
    right: null,
    top: null,
    bottom: null,
  },
} as const;

type MprKey = keyof typeof EMPTY;
type LineKey = keyof typeof EMPTY.axial;

type VtkLineSource = ReturnType<typeof vtkLineSource.newInstance>;
type VtkActor = ReturnType<typeof vtkActor.newInstance>;

type MprCoords = Record<
  MprKey,
  {
    startPoints: csCoreTypes.Point3[];
    endPoints: csCoreTypes.Point3[];
  }
>;

type MprPlanesState = Record<
  MprKey,
  Record<LineKey, VtkLineSource | null> & {
    actors?: VtkActor[];
  }
>;

const cloneEmptyPlanes = () => structuredClone(EMPTY);

export default class MprLinesTool extends CrosshairsTool {
  static toolName = "MprLines";

  defaultToolCenter = null;

  mprPlanes: MprPlanesState = cloneEmptyPlanes() as unknown as MprPlanesState;

  lineKeys: LineKey[] = ["mid", "left", "right", "top", "bottom"];

  constructor(toolProps: any) {
    super(toolProps);
  }

  getHandleNearImagePoint(
    element: HTMLDivElement,
    annotation: csToolTypes.Annotation,
    canvasCoords: csCoreTypes.Point2
  ): any {
    const enabledElement = getEnabledElement(element);
    if (!enabledElement) return null;
    const { viewport } = enabledElement;
    let isRotationHandle = true;
    let point = this._getRotationHandleNearImagePoint(
      viewport,
      annotation,
      canvasCoords,
      PROXIMITY
    );
    if (point === null) {
      isRotationHandle = false;
      point = this._getSlabThicknessHandleNearImagePoint(
        viewport,
        annotation,
        canvasCoords,
        PROXIMITY
      );
    }

    if (point) {
      if (isRotationHandle) {
        element.style.cursor =
          "url('/assets/RotationHandleArrowIcon.svg'), auto";
      } else {
        element.style.cursor =
          "url('/assets/SlabThicknessHandleArrowIcon.svg') 16 16, auto";
      }
      return point;
    } else {
      element.style.cursor = "default";
    }
  }

  _pointNearTool(element: any, annotation: any, canvasCoords: any): boolean {
    const isPointNearTool = super._pointNearTool(
      element,
      annotation,
      canvasCoords,
      PROXIMITY
    );
    if (isPointNearTool) {
      element.style.cursor = "move";
    } else {
      element.style.cursor = "default";
    }
    return isPointNearTool;
  }

  onSetToolActive() {
    super.onSetToolActive();
    this.create3dMprLines();
  }

  create3dMprLines() {
    const enabledElement = getEnabledElementByViewportId(VOLUME_VIEWPORT_ID); // viewport with 3D volume

    if (!enabledElement) return;

    const { viewport } = enabledElement;
    const renderer = viewport.getRenderer();

    const coords = this.getCoordinatedForLines(viewport);
    if (coords === undefined) return;

    const mprPlanes = Object.keys(this.mprPlanes) as MprKey[];
    if (this.mprPlanes.axial.mid === null) {
      mprPlanes.forEach((mprKey) => {
        this.createMprLines(mprKey, coords, renderer);
      });
    }
    viewport.render();
  }

  onSetToolDisabled() {
    super.onSetToolDisabled();
    if (this.mprPlanes.axial.mid === null) return;
    this.mprPlanes = cloneEmptyPlanes();
    const viewport = getEnabledElementByViewportId(VOLUME_VIEWPORT_ID)?.viewport;
    if (!viewport) return;
    viewport.getRenderer().removeAllActors();
    viewport.render();
  }

  onSetToolPassive() {
    super.onSetToolPassive();
  }

  onSetToolEnabled() {
    super.onSetToolEnabled();
    this.create3dMprLines();
  }

  _onNewVolume = () => {
    const viewportsInfo = this._getViewportsInfo();
    this.mprComputeToolCenter(viewportsInfo);
  };

  mprComputeToolCenter = (viewportsInfo: any) => {
    if (!viewportsInfo.length || viewportsInfo.length === 1) {
      console.warn(
        "For crosshairs to operate, at least two viewports must be given."
      );
      return;
    }

    // Todo: handle two same view viewport, or more than 3 viewports
    const [firstViewport, secondViewport, thirdViewport] = viewportsInfo;

    // Initialize first viewport
    const { normal: normal1, point: point1 } =
      this.initializeViewport(firstViewport);

    // Initialize second viewport
    const { normal: normal2, point: point2 } =
      this.initializeViewport(secondViewport);

    let normal3 = [0, 0, 0] as csCoreTypes.Point3;
    let point3 = [0, 0, 0] as csCoreTypes.Point3;

    // If there are three viewports
    if (thirdViewport) {
      ({ normal: normal3, point: point3 } =
        this.initializeViewport(thirdViewport));
    } else {
      // If there are only two views (viewport) associated with the crosshairs:
      // In this situation, we don't have a third information to find the
      // exact intersection, and we "assume" the third view is looking at
      // a location in between the first and second view centers
      point3 = [
        (point1[0] + point2[0]) * 0.5,
        (point1[1] + point2[1]) * 0.5,
        (point1[2] + point2[2]) * 0.5,
      ] as csCoreTypes.Point3;

      normal3 = [
        normal1[1] * normal2[2] - normal1[2] * normal2[1],
        normal1[2] * normal2[0] - normal1[0] * normal2[2],
        normal1[0] * normal2[1] - normal1[1] * normal2[0],
      ] as csCoreTypes.Point3;
    }

    // Planes of each viewport
    const firstPlane = csUtils.planar.planeEquation(normal1, point1);
    const secondPlane = csUtils.planar.planeEquation(normal2, point2);
    const thirdPlane = csUtils.planar.planeEquation(normal3, point3);

    // Calculating the intersection of 3 planes
    // prettier-ignore
    this.toolCenter = csUtils.planar.threePlaneIntersection(firstPlane, secondPlane, thirdPlane)

    utilities.triggerAnnotationRenderForViewportIds(
      viewportsInfo.map(({ viewportId }: { viewportId: string }) => viewportId)
    );
  };

  renderAnnotation = (
    enabledElement: csCoreTypes.IEnabledElement,
    svgDrawingHelper: csToolTypes.SVGDrawingHelper
  ): boolean => {
    if (enabledElement.viewport.type === "orthographic") {
      return this.renderAnnotationForOtographicView(
        enabledElement,
        svgDrawingHelper
      );
    }

    return false;
  };

  renderAnnotationForOtographicView = (
    enabledElement: csCoreTypes.IEnabledElement,
    svgDrawingHelper: csToolTypes.SVGDrawingHelper
  ) => {
    const { viewport, renderingEngine } = enabledElement;
    const elem = viewport.element;
    const camera = viewport.getCamera();
    const annotations = this._getAnnotations(enabledElement);
    const filteredAnnotations = this.filterInteractableAnnotationsForElement(
      elem,
      annotations
    );
    const viewportAnnotation = filteredAnnotations[0];

    if (!annotations?.length || !viewportAnnotation?.data) return false;

    const annotationUID = viewportAnnotation.annotationUID;

    const { clientWidth, clientHeight } = viewport.canvas;
    const canvasDiagonalLength = Math.sqrt(
      clientWidth * clientWidth + clientHeight * clientHeight
    );
    const canvasMinDimensionLength = Math.min(clientWidth, clientHeight);
    const canvasBox = [0, 0, clientWidth, clientHeight];

    const crosshairCenterCanvas = viewport.worldToCanvas(this.toolCenter);

    const otherViewportAnnotations =
      this._filterAnnotationsByUniqueViewportOrientations(
        enabledElement,
        annotations
      );

    const referenceLines: (Viewport | vec2)[][] = [];

    otherViewportAnnotations.forEach((annotation) => {
      const { viewportId } = annotation.data;

      annotation.data.handles.toolCenter = this.toolCenter;

      const otherViewport = renderingEngine.getViewport(viewportId);
      if (!otherViewport) return;
      const otherCamera = otherViewport.getCamera();

      const otherViewportControllable =
        this._getReferenceLineControllable?.(viewportId) ?? false;
      const otherViewportDraggableRotatable =
        this._getReferenceLineDraggableRotatable?.(viewportId) ?? false;
      const slabThicknessControlsOn =
        this._getReferenceLineSlabThicknessControlsOn?.(viewportId) ?? false;

      // get coordinates for the reference line
      const { clientWidth, clientHeight } = otherViewport.canvas;
      const otherCanvasDiagonalLength = Math.sqrt(
        clientWidth * clientWidth + clientHeight * clientHeight
      );
      const otherCanvasCenter: csCoreTypes.Point2 = [
        clientWidth * 0.5,
        clientHeight * 0.5,
      ];
      const otherViewportCenterWorld =
        otherViewport.canvasToWorld(otherCanvasCenter);

      const direction: csCoreTypes.Point3 = [0, 0, 0];

      if (!camera.viewPlaneNormal || !otherCamera.viewPlaneNormal) return;

      vtkMath.cross(
        camera.viewPlaneNormal as unknown as Vector3,
        otherCamera.viewPlaneNormal as unknown as Vector3,
        direction
      );
      vtkMath.normalize(direction);
      vtkMath.multiplyScalar(
        direction as csCoreTypes.Point3,
        otherCanvasDiagonalLength
      );

      const pointWorld0: csCoreTypes.Point3 = [0, 0, 0];
      vtkMath.add(otherViewportCenterWorld, direction, pointWorld0);

      const pointWorld1: csCoreTypes.Point3 = [0, 0, 0];
      vtkMath.subtract(otherViewportCenterWorld, direction, pointWorld1);

      const pointCanvas0 = viewport.worldToCanvas(pointWorld0);
      const otherViewportCenterCanvas = viewport.worldToCanvas(
        otherViewportCenterWorld
      );

      const canvasUnitVectorFromCenter = vec2.create();
      vec2.subtract(
        canvasUnitVectorFromCenter,
        pointCanvas0,
        otherViewportCenterCanvas
      );
      vec2.normalize(canvasUnitVectorFromCenter, canvasUnitVectorFromCenter);

      const canvasVectorFromCenterLong = vec2.create();

      vec2.scale(
        canvasVectorFromCenterLong,
        canvasUnitVectorFromCenter,
        canvasDiagonalLength * 100
      );
      const canvasVectorFromCenterMid = vec2.create();
      vec2.scale(
        canvasVectorFromCenterMid,
        canvasUnitVectorFromCenter,
        // to maximize the visibility of the controls, they need to be
        // placed at most at half the length of the shortest side of the canvas.
        // Chosen 0.4 to have some margin to the edge.
        canvasMinDimensionLength * 0.4
      );
      const canvasVectorFromCenterShort = vec2.create();
      vec2.scale(
        canvasVectorFromCenterShort,
        canvasUnitVectorFromCenter,
        // Chosen 0.2 because is half of 0.4.
        canvasMinDimensionLength * 0.2
      );
      const canvasVectorFromCenterStart = vec2.create();
      const centerGap = this.configuration.referenceLinesCenterGapRadius;
      vec2.scale(
        canvasVectorFromCenterStart,
        canvasUnitVectorFromCenter,
        // Don't put a gap if the the third view is missing
        otherViewportAnnotations.length === 2 ? centerGap : 0
      );

      // Computing Reference start and end (4 lines per viewport in case of 3 view MPR)
      const refLinePointOne = vec2.create();
      const refLinePointTwo = vec2.create();
      const refLinePointThree = vec2.create();
      const refLinePointFour = vec2.create();

      let refLinesCenter = vec2.clone(crosshairCenterCanvas);
      if (!otherViewportDraggableRotatable || !otherViewportControllable) {
        refLinesCenter = vec2.clone(otherViewportCenterCanvas);
      }

      vec2.add(refLinePointOne, refLinesCenter, canvasVectorFromCenterStart);
      vec2.add(refLinePointTwo, refLinesCenter, canvasVectorFromCenterLong);
      vec2.subtract(
        refLinePointThree,
        refLinesCenter,
        canvasVectorFromCenterStart
      );
      vec2.subtract(
        refLinePointFour,
        refLinesCenter,
        canvasVectorFromCenterLong
      );

      // Clipping lines to be only included in a box (canvas), we don't want
      // the lines goes beyond canvas
      utilities.math.vec2.liangBarksyClip(
        refLinePointOne,
        refLinePointTwo,
        canvasBox
      );
      utilities.math.vec2.liangBarksyClip(
        refLinePointThree,
        refLinePointFour,
        canvasBox
      );

      // Computing rotation handle positions
      const rotHandleOne = vec2.create();
      vec2.subtract(
        rotHandleOne,
        crosshairCenterCanvas,
        canvasVectorFromCenterMid
      );

      const rotHandleTwo = vec2.create();
      vec2.add(rotHandleTwo, crosshairCenterCanvas, canvasVectorFromCenterMid);

      // Computing SlabThickness (st below) position

      // SlabThickness center in canvas
      let stHandlesCenterCanvas = vec2.clone(crosshairCenterCanvas);
      if (!otherViewportDraggableRotatable && slabThicknessControlsOn) {
        stHandlesCenterCanvas = vec2.clone(otherViewportCenterCanvas);
      }

      // SlabThickness center in world
      let stHandlesCenterWorld: csCoreTypes.Point3 = [...this.toolCenter];
      if (!otherViewportDraggableRotatable && slabThicknessControlsOn) {
        stHandlesCenterWorld = [...otherViewportCenterWorld];
      }

      const worldUnitVectorFromCenter: csCoreTypes.Point3 = [0, 0, 0];
      vtkMath.subtract(pointWorld0, pointWorld1, worldUnitVectorFromCenter);
      vtkMath.normalize(worldUnitVectorFromCenter);

      const { viewPlaneNormal } = camera;
      // @ts-ignore // Todo: fix after vtk pr merged
      const { matrix } = vtkMatrixBuilder
        .buildFromDegree()
        // @ts-ignore fix after vtk pr merged
        .rotate(90, viewPlaneNormal);

      const worldUnitOrthoVectorFromCenter: csCoreTypes.Point3 = [0, 0, 0];
      vec3.transformMat4(
        worldUnitOrthoVectorFromCenter,
        worldUnitVectorFromCenter,
        matrix
      );

      //@ts-ignore
      const slabThicknessValue = otherViewport.getSlabThickness();
      const worldOrthoVectorFromCenter: csCoreTypes.Point3 = [
        ...worldUnitOrthoVectorFromCenter,
      ];
      vtkMath.multiplyScalar(worldOrthoVectorFromCenter, slabThicknessValue);

      const worldVerticalRefPoint: csCoreTypes.Point3 = [0, 0, 0];
      vtkMath.add(
        stHandlesCenterWorld,
        worldOrthoVectorFromCenter,
        worldVerticalRefPoint
      );

      // convert vertical world distances in canvas coordinates
      const canvasVerticalRefPoint = viewport.worldToCanvas(
        worldVerticalRefPoint
      );

      // points for slab thickness lines
      const canvasOrthoVectorFromCenter = vec2.create();
      vec2.subtract(
        canvasOrthoVectorFromCenter,
        stHandlesCenterCanvas,
        canvasVerticalRefPoint
      );

      const stLinePointOne = vec2.create();
      vec2.subtract(
        stLinePointOne,
        stHandlesCenterCanvas,
        canvasVectorFromCenterLong
      );
      vec2.add(stLinePointOne, stLinePointOne, canvasOrthoVectorFromCenter);

      const stLinePointTwo = vec2.create();
      vec2.add(
        stLinePointTwo,
        stHandlesCenterCanvas,
        canvasVectorFromCenterLong
      );
      vec2.add(stLinePointTwo, stLinePointTwo, canvasOrthoVectorFromCenter);

      utilities.math.vec2.liangBarksyClip(
        stLinePointOne,
        stLinePointTwo,
        canvasBox
      );

      const stLinePointThree = vec2.create();
      vec2.add(
        stLinePointThree,
        stHandlesCenterCanvas,
        canvasVectorFromCenterLong
      );
      vec2.subtract(
        stLinePointThree,
        stLinePointThree,
        canvasOrthoVectorFromCenter
      );

      const stLinePointFour = vec2.create();
      vec2.subtract(
        stLinePointFour,
        stHandlesCenterCanvas,
        canvasVectorFromCenterLong
      );
      vec2.subtract(
        stLinePointFour,
        stLinePointFour,
        canvasOrthoVectorFromCenter
      );

      utilities.math.vec2.liangBarksyClip(
        stLinePointThree,
        stLinePointFour,
        canvasBox
      );

      // points for slab thickness handles
      const stHandleOne = vec2.create();
      const stHandleTwo = vec2.create();
      const stHandleThree = vec2.create();
      const stHandleFour = vec2.create();

      vec2.subtract(
        stHandleOne,
        stHandlesCenterCanvas,
        canvasVectorFromCenterShort
      );
      vec2.add(stHandleOne, stHandleOne, canvasOrthoVectorFromCenter);
      vec2.add(stHandleTwo, stHandlesCenterCanvas, canvasVectorFromCenterShort);
      vec2.add(stHandleTwo, stHandleTwo, canvasOrthoVectorFromCenter);
      vec2.subtract(
        stHandleThree,
        stHandlesCenterCanvas,
        canvasVectorFromCenterShort
      );
      vec2.subtract(stHandleThree, stHandleThree, canvasOrthoVectorFromCenter);
      vec2.add(
        stHandleFour,
        stHandlesCenterCanvas,
        canvasVectorFromCenterShort
      );
      vec2.subtract(stHandleFour, stHandleFour, canvasOrthoVectorFromCenter);

      referenceLines.push([
        otherViewport,
        refLinePointOne,
        refLinePointTwo,
        refLinePointThree,
        refLinePointFour,
        stLinePointOne,
        stLinePointTwo,
        stLinePointThree,
        stLinePointFour,
        rotHandleOne,
        rotHandleTwo,
        stHandleOne,
        stHandleTwo,
        stHandleThree,
        stHandleFour,
      ]);
    });
    const { data } = viewportAnnotation;
    const newRtpoints: any[] = [];
    const newStpoints: any[] = [];
    const viewportColor = this._getReferenceLineColor?.(viewport.id);
    const color =
      viewportColor !== undefined
        ? viewportColor
        : (getViewportColorFallback(viewport) ?? "rgb(200, 200, 200)");

    referenceLines.forEach((line, lineIndex) => {
      // get color for the reference line
      const otherViewport: VolumeViewport = line[0] as VolumeViewport;

      const viewportColor = this._getReferenceLineColor?.(otherViewport.id);
      const viewportControllable =
        this._getReferenceLineControllable?.(otherViewport.id) ?? false;
      const viewportDraggableRotatable =
        (this._getReferenceLineDraggableRotatable?.(otherViewport.id) ??
          false) || this.configuration.mobile?.enabled;
      const viewportSlabThicknessControlsOn =
        (this._getReferenceLineSlabThicknessControlsOn?.(otherViewport.id) ??
          false) || this.configuration.mobile?.enabled;
      const selectedViewportId = data.activeViewportIds.find(
        (id: string) => id === otherViewport.id
      );

      let color =
        viewportColor !== undefined
          ? viewportColor
          : (getViewportColorFallback(otherViewport) ?? "rgb(200, 200, 200)");

      const { activeOperation } = data.handles;

      const lineActive =
        activeOperation !== null &&
        activeOperation === OPERATION.DRAG &&
        selectedViewportId;

      let lineWidth = lineActive ? 2.5 : 1;
      let lineUID = `${lineIndex}`;

      if (viewportControllable && viewportDraggableRotatable) {
        lineUID = `${lineIndex}One`;
        drawing.drawLine(
          svgDrawingHelper,
          annotationUID,
          lineUID,
          line[1] as Point2,
          line[2] as Point2,
          {
            color,
            lineWidth,
          }
        );

        lineUID = `${lineIndex}Two`;
        drawing.drawLine(
          svgDrawingHelper,
          annotationUID,
          lineUID,
          line[3] as Point2,
          line[4] as Point2,
          {
            color,
            lineWidth,
          }
        );
      } else {
        drawing.drawLine(
          svgDrawingHelper,
          annotationUID,
          lineUID,
          line[2] as Point2,
          line[4] as Point2,
          {
            color,
            lineWidth,
          }
        );
      }

      if (viewportControllable) {
        color =
          viewportColor !== undefined
            ? viewportColor
            : (getViewportColorFallback(otherViewport) ?? "rgb(200, 200, 200)");

        const rotHandlesActive =
          data.handles.activeOperation === OPERATION.ROTATE;
        const rotationHandles = [line[9], line[10]];

        const rotHandleWorldOne = [
          viewport.canvasToWorld(line[9] as Point2),
          otherViewport,
          line[1],
          line[2],
        ];
        const rotHandleWorldTwo = [
          viewport.canvasToWorld(line[10] as Point2),
          otherViewport,
          line[3],
          line[4],
        ];
        newRtpoints.push(rotHandleWorldOne, rotHandleWorldTwo);

        const slabThicknessHandlesActive =
          data.handles.activeOperation === OPERATION.SLAB;
        const slabThicknessHandles = [line[11], line[12], line[13], line[14]];

        const slabThicknessHandleWorldOne = [
          viewport.canvasToWorld(line[11] as Point2),
          otherViewport,
          line[5],
          line[6],
        ];
        const slabThicknessHandleWorldTwo = [
          viewport.canvasToWorld(line[12] as Point2),
          otherViewport,
          line[5],
          line[6],
        ];
        const slabThicknessHandleWorldThree = [
          viewport.canvasToWorld(line[13] as Point2),
          otherViewport,
          line[7],
          line[8],
        ];
        const slabThicknessHandleWorldFour = [
          viewport.canvasToWorld(line[14] as Point2),
          otherViewport,
          line[7],
          line[8],
        ];
        newStpoints.push(
          slabThicknessHandleWorldOne,
          slabThicknessHandleWorldTwo,
          slabThicknessHandleWorldThree,
          slabThicknessHandleWorldFour
        );

        if (
          (lineActive || this.configuration.mobile?.enabled) &&
          !rotHandlesActive &&
          !slabThicknessHandlesActive &&
          viewportDraggableRotatable &&
          viewportSlabThicknessControlsOn
        ) {
          // draw all handles inactive (rotation and slab thickness)
          let handleUID = `${lineIndex}One`;
          drawing.drawHandles(
            svgDrawingHelper,
            annotationUID,
            handleUID,
            rotationHandles as Point2[],
            {
              color,
              handleRadius: this.configuration.mobile?.enabled
                ? this.configuration.mobile?.handleRadius
                : 3,
              opacity: this.configuration.mobile?.enabled
                ? this.configuration.mobile?.opacity
                : 1,
              type: "circle",
            }
          );
          handleUID = `${lineIndex}Two`;
          drawing.drawHandles(
            svgDrawingHelper,
            annotationUID,
            handleUID,
            slabThicknessHandles as Point2[],
            {
              color,
              handleRadius: this.configuration.mobile?.enabled
                ? this.configuration.mobile?.handleRadius
                : 3,
              opacity: this.configuration.mobile?.enabled
                ? this.configuration.mobile?.opacity
                : 1,
              type: "rect",
            }
          );
        } else if (
          lineActive &&
          !rotHandlesActive &&
          !slabThicknessHandlesActive &&
          viewportDraggableRotatable
        ) {
          const handleUID = `${lineIndex}`;
          // draw rotation handles inactive
          drawing.drawHandles(
            svgDrawingHelper,
            annotationUID,
            handleUID,
            rotationHandles as Point2[],
            {
              color,
              handleRadius: this.configuration.mobile?.enabled
                ? this.configuration.mobile?.handleRadius
                : 3,
              opacity: this.configuration.mobile?.enabled
                ? this.configuration.mobile?.opacity
                : 1,
              type: "circle",
            }
          );
        } else if (
          selectedViewportId &&
          !rotHandlesActive &&
          !slabThicknessHandlesActive &&
          viewportSlabThicknessControlsOn
        ) {
          const handleUID = `${lineIndex}`;
          // draw slab thickness handles inactive
          drawing.drawHandles(
            svgDrawingHelper,
            annotationUID,
            handleUID,
            slabThicknessHandles as Point2[],
            {
              color,
              handleRadius: this.configuration.mobile?.enabled
                ? this.configuration.mobile?.handleRadius
                : 3,
              opacity: this.configuration.mobile?.enabled
                ? this.configuration.mobile?.opacity
                : 1,
              type: "rect",
            }
          );
        } else if (rotHandlesActive && viewportDraggableRotatable) {
          const handleUID = `${lineIndex}`;
          // draw all rotation handles as active
          drawing.drawHandles(
            svgDrawingHelper,
            annotationUID,
            handleUID,
            rotationHandles as Point2[],
            {
              color,
              handleRadius: 2,
              fill: color,
              type: "circle",
            }
          );
        } else if (
          slabThicknessHandlesActive &&
          selectedViewportId &&
          viewportSlabThicknessControlsOn
        ) {
          // draw only the slab thickness handles for the active viewport as active
          drawing.drawHandles(
            svgDrawingHelper,
            annotationUID,
            lineUID,
            slabThicknessHandles as Point2[],
            {
              color,
              handleRadius: 2,
              fill: color,
              type: "rect",
            }
          );
        }
        const slabThicknessValue = otherViewport.getSlabThickness();
        if (slabThicknessValue > 0.5 && viewportSlabThicknessControlsOn) {
          // draw slab thickness reference lines
          lineUID = `${lineIndex}STOne`;
          drawing.drawLine(
            svgDrawingHelper,
            annotationUID,
            lineUID,
            line[5] as Point2,
            line[6] as Point2,
            {
              color,
              width: 1,
              lineDash: [2, 3],
            }
          );

          lineUID = `${lineIndex}STTwo`;
          drawing.drawLine(
            svgDrawingHelper,
            annotationUID,
            lineUID,
            line[7] as Point2,
            line[8] as Point2,
            {
              color,
              width: line,
              lineDash: [2, 3],
            }
          );
        }
      }
    });

    // Save new handles points in annotation
    data.handles.rotationPoints = newRtpoints;
    data.handles.slabThicknessPoints = newStpoints;

    if (this.configuration.viewportIndicators) {
      const { viewportIndicatorsConfig } = this.configuration;

      const xOffset = viewportIndicatorsConfig?.xOffset || 0.95;
      const yOffset = viewportIndicatorsConfig?.yOffset || 0.05;
      const referenceColorCoordinates = [
        clientWidth * xOffset,
        clientHeight * yOffset,
      ];

      const circleRadius =
        viewportIndicatorsConfig?.circleRadius || canvasDiagonalLength * 0.01;

      const circleUID = "0";
      drawing.drawCircle(
        svgDrawingHelper,
        annotationUID,
        circleUID,
        referenceColorCoordinates as csCoreTypes.Point2,
        circleRadius,
        { color, fill: color }
      );
    }

    if (this.mprPlanes.axial.mid !== null) {
      this.updateMprLines();
    } else {
      this.create3dMprLines();
    }

    return true;
  };

  // RENDERING LINES IN 3D VIEW BASED ON TOOLCENTER
  // this approach must be updated, to show also slabs and rotation
  updateMprLines = () => {
    this.renderLineFor3dVolume();
  };

  renderLineFor3dVolume = () => {
    const enabledElement = getEnabledElementByViewportId(VOLUME_VIEWPORT_ID);

    if (!enabledElement) {
      this.mprPlanes = cloneEmptyPlanes();
      return;
    }
    const { viewport } = enabledElement; // viewport with 3D volume
    const mprPlanes = Object.keys(this.mprPlanes) as MprKey[];

    const coords = this.getCoordinatedForLines(viewport);
    if (!coords) return;

    mprPlanes.forEach((mprKey) => {
      const viewports =
        enabledElement.renderingEngine.getViewports();
      const mprViewports = viewports.filter(
        (viewport) => viewport.type === "orthographic"
      );
      this.rotateMprLines(mprKey, mprViewports, coords[mprKey]);
    });
    viewport.render();
  };

  rotateMprLines(
    mprKey: MprKey,
    viewports: csCoreTypes.IViewport[],
    coords: MprCoords[MprKey]
  ) {
    const viewport = viewports.find(
      (view) => view.options.orientation === mprKey
    );
    if (!viewport) return;

    const viewport3D = viewport
      .getRenderingEngine()
      .getViewport(VOLUME_VIEWPORT_ID);

    if (!viewport3D) {
      this.mprPlanes = cloneEmptyPlanes();
      return;
    }

    const camera = viewport.getCamera();
    if (!camera.viewPlaneNormal) return;
    const cameraNormal = camera.viewPlaneNormal as unknown as Vector3;

    const normal: Record<MprKey, Vector3> = {
      axial: [-0, -0, -1],
      sagittal: [1, -0, -0],
      coronal: [-0, -1, -0],
    };

    if (vtkMath.dot(normal[mprKey], cameraNormal) === 1) {
      this.lineKeys.map((lineKey, i) => {
        const startPoint = coords.startPoints[i];
        const endPoint = coords.endPoints[i];

        this.mprPlanes[mprKey][lineKey]?.setPoint1(startPoint);
        this.mprPlanes[mprKey][lineKey]?.setPoint2(
          endPoint[0],
          endPoint[1],
          endPoint[2]
        );
      });
    } else {
      // if (mprKey !== 'axial') return; // if uncommented , only green axis can rotate
      this.lineKeys.map((lineKey, i) => {
        const startPoint = coords.startPoints[i];
        const endPoint = coords.endPoints[i];

        const rotatedStartPoint = this.rotatePoint(
          startPoint,
          normal[mprKey],
          cameraNormal
        );
        const rotatedEndPoint = this.rotatePoint(
          endPoint,
          normal[mprKey],
          cameraNormal
        );

        this.mprPlanes[mprKey][lineKey]?.setPoint1(rotatedStartPoint);
        this.mprPlanes[mprKey][lineKey]?.setPoint2(
          rotatedEndPoint[0],
          rotatedEndPoint[1],
          rotatedEndPoint[2]
        );
      });
    }
  }

  normalizeVector(vector: Vector3): Vector3 {
    const magnitude = Math.sqrt(
      vector[0] * vector[0] + vector[1] * vector[1] + vector[2] * vector[2]
    );
    return [
      vector[0] / magnitude,
      vector[1] / magnitude,
      vector[2] / magnitude,
    ];
  }

  //---
  rotatePoint(point: Vector3, oldNormal1: Vector3, newNormal1: Vector3): Vector3 {
    const oldNormal: Vector3 = this.normalizeVector(oldNormal1) as Vector3;
    const newNormal: Vector3 = this.normalizeVector(newNormal1) as Vector3;
    // Create rotation matrix using Rodrigues' rotation formula
    const axis: Vector3 = [0, 0, 0];
    vtkMath.cross(oldNormal, newNormal, axis);
    const theta = Math.acos(vtkMath.dot(oldNormal, newNormal));
    const rm = rotationMatrix(theta, axis);

    const translatedPoint = this.subtractVectors(point, this.toolCenter);

    // Rotate the point using the rotation matrix
    const rotatedPoint = this.multiplyMatrixVector(rm, translatedPoint);

    const finalPoint = this.addVectors(rotatedPoint, this.toolCenter);

    return finalPoint;
  }

  normVector([x, y, z]: Vector3): Vector3 {
    const magnitude = Math.sqrt(x * x + y * y + z * z);
    return [x / magnitude, y / magnitude, z / magnitude];
  }

  multiplyMatrixVector(matrix: any, vector: Vector3): Vector3 {
    const result: Vector3 = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        result[i] += matrix[i][j] * vector[j];
      }
    }
    return result;
  }

  createMprLines(mprKey: MprKey, coords: MprCoords, renderer: any): void {
    const normalizedColor = COLORS[mprKey].map((c: number) => c / 255);
    const actors = this.lineKeys.map((lineKey, i) => {
      const line = this.createLine(
        coords[mprKey].startPoints[i],
        coords[mprKey].endPoints[i]
      );

      const mapper = vtkMapper.newInstance();
      mapper.setInputConnection(line.getOutputPort());

      const actor = vtkActor.newInstance();
      actor.setMapper(mapper);

      actor
        .getProperty()
        .setColor(normalizedColor[0], normalizedColor[1], normalizedColor[2]);
      actor.getProperty().setLineWidth(2); // Set line width

      this.mprPlanes[mprKey][lineKey] = line;

      renderer.addActor(actor);

      return actor;
    });

    this.mprPlanes[mprKey].actors = actors;
  }

  updateMprLinesPosition(mprKey: MprKey, coords: MprCoords): void {
    this.lineKeys.map((lineKey, i) => {
      this.mprPlanes[mprKey][lineKey]?.setPoint1(coords[mprKey].startPoints[i]);
      const endPoint = coords[mprKey].endPoints[i];
      this.mprPlanes[mprKey][lineKey]?.setPoint2(
        endPoint[0],
        endPoint[1],
        endPoint[2]
      );
    });
  }

  createLine = (point1: csCoreTypes.Point3, point2: csCoreTypes.Point3): VtkLineSource => {
    const lineSource = vtkLineSource.newInstance();

    lineSource.setPoint1(point1);
    lineSource.setPoint2(point2[0], point2[1], point2[2]);

    return lineSource;
  };

  addVectors(vector1: Vector3, vector2: Vector3): Vector3 {
    return [
      vector1[0] + vector2[0],
      vector1[1] + vector2[1],
      vector1[2] + vector2[2],
    ];
  }

  subtractVectors(vector1: Vector3, vector2: Vector3): Vector3 {
    return [
      vector1[0] - vector2[0],
      vector1[1] - vector2[1],
      vector1[2] - vector2[2],
    ];
  }

  //line coordinates without rotation
  getCoordinatedForLines(viewport: any): MprCoords | undefined {
    const volumeActors = viewport.getActors();
    if (!volumeActors.length) return;

    const volumeActor = volumeActors[0].actor;
    const [xmin, xmax, ymin, ymax, zmin, zmax] = volumeActor.getBounds();
    const [x, y, z] = this.toolCenter;

    return {
      axial: {
        startPoints: [
          [xmin, y, z],
          [xmin, ymin, z],
          [xmax, ymin, z],
          [xmax, ymax, z],
          [xmin, ymax, z],
        ],
        endPoints: [
          [xmax, y, z],
          [xmax, ymin, z],
          [xmax, ymax, z],
          [xmin, ymax, z],
          [xmin, ymin, z],
        ],
      },
      sagittal: {
        startPoints: [
          [x, ymin, z],
          [x, ymin, zmin],
          [x, ymin, zmax],
          [x, ymax, zmax],
          [x, ymax, zmin],
        ],
        endPoints: [
          [x, ymax, z],
          [x, ymin, zmax],
          [x, ymax, zmax],
          [x, ymax, zmin],
          [x, ymin, zmin],
        ],
      },
      coronal: {
        startPoints: [
          [x, y, zmin],
          [xmin, y, zmin],
          [xmax, y, zmin],
          [xmax, y, zmax],
          [xmin, y, zmax],
        ],
        endPoints: [
          [x, y, zmax],
          [xmin, y, zmax],
          [xmin, y, zmin],
          [xmax, y, zmin],
          [xmax, y, zmax],
        ],
      },
    };
  }
}
