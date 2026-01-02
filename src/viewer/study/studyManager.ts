import { metaData } from "@cornerstonejs/core";

export type SeriesKind =
  | "VOLUME_CANDIDATE"
  | "STACK"
  | "MULTIFRAME_CINE"
  | "SINGLE_IMAGE"
  | "NON_IMAGE";

export interface InstanceRecord {
  imageId: string;
  sopInstanceUid?: string;
  instanceNumber?: number;
  imageOrientationPatient?: number[];
  imagePositionPatient?: number[];
}

export interface SeriesRecord {
  studyInstanceUid?: string;
  seriesInstanceUid: string;
  modality?: string;
  sopClassUid?: string;
  numberOfFrames?: number;
  photometricInterpretation?: string;
  frameOfReferenceUID?: string;
  instances: InstanceRecord[];
  seriesKind: SeriesKind;
  defaultLayout: "mpr" | "stack";
  showCine: boolean;
}

const NON_IMAGE_SOP_CLASS_UID_PREFIXES = [
  // SR
  "1.2.840.10008.5.1.4.1.1.88",
];

const NON_IMAGE_SOP_CLASS_UIDS = new Set<string>([
  // SEG
  "1.2.840.10008.5.1.4.1.1.66.4",
  // RTSTRUCT
  "1.2.840.10008.5.1.4.1.1.481.3",
]);

function safeArray(value: unknown): number[] | undefined {
  return Array.isArray(value) ? (value as number[]) : undefined;
}

function getStudyInstanceUid(imageId: string): string | undefined {
  const mod: any = metaData.get("generalStudyModule", imageId);
  return mod?.studyInstanceUID;
}

function getSeriesModule(imageId: string): any {
  return metaData.get("generalSeriesModule", imageId);
}

function getSopCommonModule(imageId: string): any {
  return metaData.get("sopCommonModule", imageId);
}

function getGeneralImageModule(imageId: string): any {
  return metaData.get("generalImageModule", imageId);
}

function getMultiframeModule(imageId: string): any {
  return metaData.get("multiframeModule", imageId);
}

function getImagePlaneModule(imageId: string): any {
  return metaData.get("imagePlaneModule", imageId);
}

function getImagePixelModule(imageId: string): any {
  return metaData.get("imagePixelModule", imageId);
}

function computeNormal(iop: number[]): [number, number, number] {
  const row = [iop[0], iop[1], iop[2]];
  const col = [iop[3], iop[4], iop[5]];
  // cross(row, col)
  return [
    row[1] * col[2] - row[2] * col[1],
    row[2] * col[0] - row[0] * col[2],
    row[0] * col[1] - row[1] * col[0],
  ];
}

function dot3(a: [number, number, number], b: number[]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function isNonImageSopClassUid(sopClassUid?: string): boolean {
  if (!sopClassUid) return false;
  if (NON_IMAGE_SOP_CLASS_UIDS.has(sopClassUid)) return true;
  return NON_IMAGE_SOP_CLASS_UID_PREFIXES.some((p) => sopClassUid.startsWith(p));
}

function classifySeries(series: Omit<SeriesRecord, "seriesKind" | "defaultLayout" | "showCine">): {
  seriesKind: SeriesKind;
  defaultLayout: "mpr" | "stack";
  showCine: boolean;
} {
  if (isNonImageSopClassUid(series.sopClassUid)) {
    return { seriesKind: "NON_IMAGE", defaultLayout: "stack", showCine: false };
  }

  const count = series.instances.length;

  if (count <= 1) {
    return { seriesKind: "SINGLE_IMAGE", defaultLayout: "stack", showCine: false };
  }

  if ((series.numberOfFrames ?? 0) > 1) {
    return { seriesKind: "MULTIFRAME_CINE", defaultLayout: "stack", showCine: true };
  }

  const modality = (series.modality ?? "").toUpperCase();
  const looksLikeVolumeModality = modality === "CT" || modality === "MR";

  // Volume candidate needs at least a handful of slices + valid orientation/position.
  const iop = series.instances.find((i) => i.imageOrientationPatient?.length === 6)
    ?.imageOrientationPatient;
  const hasSomeIpp = series.instances.some((i) => i.imagePositionPatient?.length === 3);

  if (looksLikeVolumeModality && count >= 10 && iop && hasSomeIpp) {
    return { seriesKind: "VOLUME_CANDIDATE", defaultLayout: "mpr", showCine: false };
  }

  return { seriesKind: "STACK", defaultLayout: "stack", showCine: false };
}

export function buildSeriesIndex(imageIds: string[]): SeriesRecord[] {
  const filtered = imageIds.filter((id) => typeof id === "string" && id.length > 0);

  const bySeries = new Map<
    string,
    Omit<SeriesRecord, "seriesKind" | "defaultLayout" | "showCine">
  >();

  for (const imageId of filtered) {
    const studyInstanceUid = getStudyInstanceUid(imageId);

    const seriesModule = getSeriesModule(imageId) ?? {};
    const sopCommon = getSopCommonModule(imageId) ?? {};
    const generalImage = getGeneralImageModule(imageId) ?? {};
    const multiframe = getMultiframeModule(imageId) ?? {};
    const imagePlane = getImagePlaneModule(imageId) ?? {};
    const imagePixel = getImagePixelModule(imageId) ?? {};

    const seriesInstanceUid: string = seriesModule.seriesInstanceUID ?? "unknown-series";

    const rec = bySeries.get(seriesInstanceUid) ?? {
      studyInstanceUid,
      seriesInstanceUid,
      modality: seriesModule.modality,
      sopClassUid: sopCommon.sopClassUID,
      numberOfFrames: multiframe.NumberOfFrames,
      photometricInterpretation: imagePixel.photometricInterpretation,
      frameOfReferenceUID: seriesModule.frameOfReferenceUID,
      instances: [] as InstanceRecord[],
    };

    const instance: InstanceRecord = {
      imageId,
      sopInstanceUid: sopCommon.sopInstanceUID,
      instanceNumber: generalImage.instanceNumber,
      imageOrientationPatient: safeArray(imagePlane.imageOrientationPatient),
      imagePositionPatient: safeArray(imagePlane.imagePositionPatient),
    };

    rec.instances.push(instance);
    bySeries.set(seriesInstanceUid, rec);
  }

  const seriesList: SeriesRecord[] = [];
  for (const series of bySeries.values()) {
    const { seriesKind, defaultLayout, showCine } = classifySeries(series);
    seriesList.push({ ...series, seriesKind, defaultLayout, showCine });
  }

  return seriesList;
}

export function sortSeriesImageIds(series: SeriesRecord): string[] {
  const instances = [...series.instances];

  const firstIop = instances.find((i) => i.imageOrientationPatient?.length === 6)
    ?.imageOrientationPatient;

  if (firstIop) {
    const normal = computeNormal(firstIop);
    const withPos = instances.map((inst) => {
      const ipp = inst.imagePositionPatient;
      const pos = ipp && ipp.length === 3 ? dot3(normal, ipp) : undefined;
      return { inst, pos };
    });

    const hasEnoughPos = withPos.filter((x) => x.pos !== undefined).length >=
      Math.min(5, instances.length);

    if (hasEnoughPos) {
      withPos.sort((a, b) => {
        if (a.pos === undefined && b.pos === undefined) return 0;
        if (a.pos === undefined) return 1;
        if (b.pos === undefined) return -1;
        return a.pos - b.pos;
      });
      return withPos.map((x) => x.inst.imageId);
    }
  }

  // Fallback: InstanceNumber -> SOPInstanceUID -> stable
  instances.sort((a, b) => {
    const an = a.instanceNumber;
    const bn = b.instanceNumber;
    if (typeof an === "number" && typeof bn === "number") return an - bn;
    if (typeof an === "number") return -1;
    if (typeof bn === "number") return 1;

    const asop = a.sopInstanceUid ?? "";
    const bsop = b.sopInstanceUid ?? "";
    if (asop && bsop) return asop.localeCompare(bsop);
    return a.imageId.localeCompare(b.imageId);
  });

  return instances.map((i) => i.imageId);
}

export function pickDefaultSeries(seriesList: SeriesRecord[]): SeriesRecord | null {
  if (!seriesList.length) return null;

  // Prefer a volume candidate (CT/MR) with most instances
  const volumeCandidates = seriesList
    .filter((s) => s.seriesKind === "VOLUME_CANDIDATE")
    .sort((a, b) => b.instances.length - a.instances.length);

  if (volumeCandidates.length) return volumeCandidates[0];

  // Otherwise pick the biggest image series (ignore NON_IMAGE)
  const imageSeries = seriesList
    .filter((s) => s.seriesKind !== "NON_IMAGE")
    .sort((a, b) => b.instances.length - a.instances.length);

  return imageSeries[0] ?? seriesList[0];
}
