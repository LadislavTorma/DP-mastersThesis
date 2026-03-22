import { useEffect, useMemo, useRef, useState } from "react";
import * as nifti from "nifti-reader-js";
import { extractImagesFromZip, handleFileUpload } from "../viewer/DCMloader/loadFromFileUtils";
import { getRenderingEngine, volumeLoader } from "@cornerstonejs/core";
import { segmentation, Enums as csToolsEnums } from "@cornerstonejs/tools";
import {
  buildSeriesIndex,
  pickDefaultSeries,
  sortSeriesImageIds,
  type SeriesRecord,
} from "../viewer/study/studyManager";
import { TOTALSEG_LABEL_OPTIONS, TOTALSEG_LABELS } from "./totalsegLabels";
import LearningToolbar from "./LearningToolbar";
import TestingViewer from "./testing/core/TestingViewer";
import {
  LEARNING_NIFTI_VOLUME_ID,
  LEARNING_VOLUME_ID,
  LEARNING_VOLUME_TOOLGROUP,
  useLearningToolset,
} from "./testing/learning/LearningToolset";

// Plná Totalseg segmentation ako volume načítaná z NIfTI.
const SEG_FULL_VOLUME_ID = "nifti:totalsegFull";

// Plná labelmap z viacerých mask súborov (merged).
const SEG_FULL_LABELMAP_VOLUME_ID = "totalsegFullLabelmap";

// Derived labelmap volume, ktorý renderujeme ako overlay (typicky iba vybraný organ).
const SEG_SELECTED_LABELMAP_VOLUME_ID = "totalsegSelectedLabelmap";

// Segmentation ID v Cornerstone Tools state.
const SEGMENTATION_ID = "totalsegSelected";

// UI tokeny
const card =
  "rounded-2xl border border-white/10 bg-white/[0.04] shadow-lg shadow-black/30";
const btn =
  "inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-zinc-100 hover:bg-white/[0.08] active:bg-white/[0.10] transition disabled:opacity-40 disabled:pointer-events-none";
const field =
  "w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-zinc-100 outline-none focus:ring-2 focus:ring-white/10";

type LabelPickMode = "single" | "all";

function normalizeLabelKey(value: string) {
  const fileName = value.split(/[\\/]/).pop() ?? value;
  return fileName
    .toLowerCase()
    .replace(/\.nii(\.gz)?$/, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const TOTALSEG_NAME_TO_ID = new Map<string, number>(
  Object.entries(TOTALSEG_LABELS).map(([id, name]) => [normalizeLabelKey(name), Number(id)])
);

function getScalarData(volume: any): any | null {
  try {
    const vm = volume?.voxelManager;
    const d = vm?.getCompleteScalarDataArray?.() ?? vm?.getScalarData?.();
    if (d) return d;
  } catch {
  }

  try {
    const d = volume?.getScalarData?.();
    if (d) return d;
  } catch {
  }

  try {
    if (volume?.scalarData) return volume.scalarData;
  } catch {
  }

  try {
    const scalars =
      volume?.imageData?.getPointData?.()?.getScalars?.()?.getData?.();
    if (scalars) return scalars;
  } catch {
  }

  return null;
}

function getDimensions(volume: any): [number, number, number] | null {
  try {
    const dims = volume?.dimensions;
    if (Array.isArray(dims) && dims.length >= 3) return [dims[0], dims[1], dims[2]];
  } catch {
  }

  try {
    const dims = volume?.voxelManager?.dimensions;
    if (Array.isArray(dims) && dims.length >= 3) return [dims[0], dims[1], dims[2]];
  } catch {
  }

  try {
    const d = volume?.imageData?.getDimensions?.();
    if (Array.isArray(d) && d.length >= 3) return [d[0], d[1], d[2]];
  } catch {
  }

  return null;
}

function clampInt(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Math.trunc(v)));
}

async function inspectSegmentationData(data: ArrayLike<number>) {
  let hasNonZero = false;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  const chunk = 1_000_000;

  for (let i = 0; i < data.length; i += chunk) {
    const end = Math.min(data.length, i + chunk);
    for (let j = i; j < end; j++) {
      const value = Number(data[j] ?? 0);
      if (value !== 0) {
        hasNonZero = true;
      }
      if (value < min) min = value;
      if (value > max) max = value;
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  return { hasNonZero, min, max };
}

function createTypedArrayForNifti(
  header: nifti.NIFTI1 | nifti.NIFTI2,
  imageBuffer: ArrayBuffer
): ArrayLike<number> {
  switch (header.datatypeCode) {
    case nifti.NIFTI1.TYPE_UINT8:
      return new Uint8Array(imageBuffer);
    case nifti.NIFTI1.TYPE_INT8:
      return new Int8Array(imageBuffer);
    case nifti.NIFTI1.TYPE_UINT16:
      return new Uint16Array(imageBuffer);
    case nifti.NIFTI1.TYPE_INT16:
      return new Int16Array(imageBuffer);
    case nifti.NIFTI1.TYPE_UINT32:
      return new Uint32Array(imageBuffer);
    case nifti.NIFTI1.TYPE_INT32:
      return new Int32Array(imageBuffer);
    case nifti.NIFTI1.TYPE_FLOAT32:
      return new Float32Array(imageBuffer);
    case nifti.NIFTI1.TYPE_FLOAT64:
      return new Float64Array(imageBuffer);
    default:
      throw new Error(`Unsupported NIfTI datatype for segmentation: ${header.datatypeCode}`);
  }
}

async function readNiftiMaskData(file: File): Promise<{
  dims: [number, number, number];
  values: ArrayLike<number>;
}> {
  let data = await file.arrayBuffer();
  if (nifti.isCompressed(data)) {
    data = nifti.decompress(data) as ArrayBuffer;
  }

  if (!nifti.isNIFTI(data)) {
    throw new Error(`Invalid NIfTI mask file: ${file.name}`);
  }

  const header = nifti.readHeader(data);
  if (!header) {
    throw new Error(`NIfTI header could not be read: ${file.name}`);
  }

  const image = nifti.readImage(header, data);
  const dims: [number, number, number] = [
    Number(header.dims[1] ?? 0),
    Number(header.dims[2] ?? 0),
    Number(header.dims[3] ?? 0),
  ];

  return {
    dims,
    values: createTypedArrayForNifti(header, image),
  };
}

function resolveAssetUrl(path: string) {
  const base = import.meta.env.BASE_URL || "/";
  const baseUrl = new URL(base, window.location.origin);
  const normalized = path.startsWith("/") ? path.slice(1) : path;
  return new URL(normalized, baseUrl).toString();
}

const DEMO_CT_PATH = "learning/case01/ct.nii.gz";
const DEMO_SEG_PATH = "learning/case01/seg_multilabel.nii.gz";

export default function EducationLearningPage() {
  const [imageIds, setImageIds] = useState<string[]>([]);
  const [seriesList, setSeriesList] = useState<SeriesRecord[]>([]);
  const [selectedSeries, setSelectedSeries] = useState<SeriesRecord | null>(null);

  const [segImageIds, setSegImageIds] = useState<string[]>([]);
  const [segMaskFiles, setSegMaskFiles] = useState<File[]>([]);

  const [isLoadingCt, setIsLoadingCt] = useState(false);
  const [isLoadingSeg, setIsLoadingSeg] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [pickMode, setPickMode] = useState<LabelPickMode>("single");
  const [query, setQuery] = useState("");
  const [selectedLabel, setSelectedLabel] = useState<number | null>(null);

  const activeSegmentationIdRef = useRef<string | null>(null);

  // Cache volume objekty, nech to zbytočne nenačítava na každý klik.
  const fullSegVolumeRef = useRef<any>(null);
  const derivedLabelmapVolumeRef = useRef<any>(null);

  const [activeViewportId, setActiveViewportId] = useState<string | null>(null);
  const activeViewportElRef = useRef<HTMLDivElement | null>(null);
  const [renderingEngineId, setRenderingEngineId] = useState<string | undefined>(undefined);

  const isNiftiCt = imageIds.some((id) => id.startsWith("nifti:"));
  const currentCtVolumeId = isNiftiCt ? LEARNING_NIFTI_VOLUME_ID : LEARNING_VOLUME_ID;
  const canMpr = selectedSeries?.seriesKind === "VOLUME_CANDIDATE" || isNiftiCt;

  const toolset = useLearningToolset(currentCtVolumeId);
  const viewports = toolset.viewports as any[];
  const hasSegmentation = segImageIds.length > 0 || segMaskFiles.length > 0;

  const filteredLabelOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return TOTALSEG_LABEL_OPTIONS;
    return TOTALSEG_LABEL_OPTIONS.filter((o) =>
      `${o.id} ${o.name}`.toLowerCase().includes(q)
    );
  }, [query]);

  const onViewportActivated = (viewportId?: string) => {
    setActiveViewportId(viewportId ?? null);
  };

  const loadDemoCt = async () => {
    setError(null);
    setIsLoadingCt(true);
    try {
      const url = resolveAssetUrl(DEMO_CT_PATH);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Nepodarilo sa načítať CT demo (${res.status}).`);
      const blob = await res.blob();
      const file = new File([blob], "ct.nii.gz", { type: "application/gzip" });

      const ids = await handleFileUpload(file);
      if (!ids?.length) throw new Error("CT demo je prázdne alebo sa nedalo spracovať.");

      const list = buildSeriesIndex(ids);
      setSeriesList(list);

      const picked = pickDefaultSeries(list);
      if (!picked) throw new Error("Nenašla sa vhodná CT séria v deme.");

      setSelectedSeries(picked);
      setImageIds(sortSeriesImageIds(picked));
    } catch (e: any) {
      setError(e?.message ?? "Chyba pri načítaní CT demo.");
    } finally {
      setIsLoadingCt(false);
    }
  };

  const loadDemoSeg = async () => {
    setError(null);
    setIsLoadingSeg(true);
    try {
      const url = resolveAssetUrl(DEMO_SEG_PATH);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Nepodarilo sa načítať TotalSegmentator demo (${res.status}).`);
      const blob = await res.blob();
      const file = new File([blob], "seg_multilabel.nii.gz", { type: "application/gzip" });

      const ids = await handleFileUpload(file);
      if (!ids?.length) throw new Error("Segmentation demo je prázdne alebo sa nedalo spracovať.");
      setSegMaskFiles([]);
      setSegImageIds(ids);
    } catch (e: any) {
      setError(e?.message ?? "Chyba pri načítaní segmentation demo.");
    } finally {
      setIsLoadingSeg(false);
    }
  };

  const onCtUpload = async (file: File) => {
    setError(null);
    setIsLoadingCt(true);
    try {
      const ids = await handleFileUpload(file);
      if (!ids?.length) throw new Error("CT súbor je prázdny alebo sa nedal spracovať.");

      const list = buildSeriesIndex(ids);
      setSeriesList(list);

      const picked = pickDefaultSeries(list);
      if (!picked) throw new Error("Nenašla sa vhodná séria.");

      setSelectedSeries(picked);
      setImageIds(sortSeriesImageIds(picked));
    } catch (e: any) {
      setError(e?.message ?? "Chyba pri nahratí CT.");
    } finally {
      setIsLoadingCt(false);
    }
  };

  const onSegUpload = async (file: File) => {
    setError(null);
    setIsLoadingSeg(true);
    try {
      const labelFromName = TOTALSEG_NAME_TO_ID.get(normalizeLabelKey(file.name));
      const lowerName = file.name.toLowerCase();
      const isZip =
        (file.type.includes("zip") || lowerName.endsWith(".zip")) &&
        file.type !== "application/x-gzip" &&
        file.type !== "application/gzip";

      if (isZip) {
        const files = await extractImagesFromZip(file as File);
        const niftiFiles = files.filter((f) => {
          const n = f.name.toLowerCase();
          return n.endsWith(".nii") || n.endsWith(".nii.gz");
        });

        if (!niftiFiles.length) {
          throw new Error("V ZIPe neboli ziadne .nii/.nii.gz subory.");
        }

        if (niftiFiles.length === 1) {
          const ids = await handleFileUpload(niftiFiles[0]);
          if (!ids?.length)
            throw new Error("Segmentation subor je prazdny alebo sa nedal spracovat.");
          setSegMaskFiles([]);
          setSegImageIds(ids);
        } else {
          setSegImageIds([]);
          setSegMaskFiles(niftiFiles);
        }
      } else {
        if (labelFromName) {
          setSegImageIds([]);
          setSegMaskFiles([file]);
          setPickMode("single");
          setSelectedLabel(labelFromName);
        } else {
          const ids = await handleFileUpload(file);
          if (!ids?.length)
            throw new Error("Segmentation súbor je prázdny alebo sa nedal spracovať.");
          setSegMaskFiles([]);
          setSegImageIds(ids);
        }
      }
    } catch (e: any) {
      setError(e?.message ?? "Chyba pri nahratí segmentation.");
    } finally {
      setIsLoadingSeg(false);
    }
  };

  const onSegFilesUpload = async (files: File[]) => {
    if (!files.length) return;

    if (files.length === 1) {
      await onSegUpload(files[0]);
      return;
    }

    setError(null);
    setIsLoadingSeg(true);
    try {
      const niftiFiles = files.filter((file) => {
        const lowerName = file.name.toLowerCase();
        return lowerName.endsWith(".nii") || lowerName.endsWith(".nii.gz");
      });

      if (!niftiFiles.length) {
        throw new Error("No .nii or .nii.gz segmentation files were selected.");
      }

      const namedMaskFiles = niftiFiles.filter((file) =>
        TOTALSEG_NAME_TO_ID.has(normalizeLabelKey(file.name))
      );

      if (namedMaskFiles.length !== niftiFiles.length) {
        const unknownNames = niftiFiles
          .filter((file) => !TOTALSEG_NAME_TO_ID.has(normalizeLabelKey(file.name)))
          .slice(0, 4)
          .map((file) => file.name)
          .join(", ");
        throw new Error(
          `Some segmentation files could not be matched to TotalSegmentator labels: ${unknownNames}`
        );
      }

      setSegImageIds([]);
      setSegMaskFiles(namedMaskFiles);
      setPickMode("single");
      setSelectedLabel(TOTALSEG_NAME_TO_ID.get(normalizeLabelKey(namedMaskFiles[0].name)) ?? null);
    } catch (e: any) {
      setError(e?.message ?? "Failed to upload segmentation files.");
    } finally {
      setIsLoadingSeg(false);
    }
  };

  // Keď zmeníš sériu, uprac state a segmentation.
  useEffect(() => {
    setSelectedLabel(null);
    setSegImageIds([]);
    setSegMaskFiles([]);
  }, [selectedSeries?.seriesInstanceUid]);

  // Initializácia Totalseg overlay.
  useEffect(() => {
    if (!imageIds.length) return;
    if (!segImageIds.length && !segMaskFiles.length) return;
    if (!canMpr) return;

    let cancelled = false;

    const viewportIds = viewports.map((v) => v.id);

    const cleanupPrev = () => {
      const prevId = activeSegmentationIdRef.current;
      if (!prevId) return;

      for (const vpId of viewportIds) {
        try {
          segmentation.removeSegmentationRepresentations(
            vpId,
            { segmentationId: prevId },
            true
          );
        } catch {
        }
      }

      try {
        segmentation.removeSegmentation(prevId);
      } catch {
      }

      activeSegmentationIdRef.current = null;
      fullSegVolumeRef.current = null;
      derivedLabelmapVolumeRef.current = null;
    };

    const init = async () => {
      cleanupPrev();
      if (cancelled) return;
      let mergedMaskHasData = false;

      // Base CT volume.
      const baseVolume = await volumeLoader.createAndCacheVolume(currentCtVolumeId, { imageIds });
      await baseVolume.load();
      const baseDims = getDimensions(baseVolume);

      if (segMaskFiles.length) {
        const fullLabelmap = await volumeLoader.createAndCacheDerivedLabelmapVolume(
          currentCtVolumeId,
          { volumeId: SEG_FULL_LABELMAP_VOLUME_ID }
        );
        await fullLabelmap.load?.();
        const fullDims = getDimensions(fullLabelmap);
        if (!fullDims) {
          throw new Error("Nepodarilo sa nacitat labelmap data pre masky.");
        }

        // Write to a local buffer; commit with setCompleteScalarDataArray at the end.
        // getCompleteScalarDataArray() returns a copy each call, so direct writes don't persist.
        const totalN = fullDims[0] * fullDims[1] * fullDims[2];
        const mergedBuffer = new Uint8Array(totalN);

        const unknownFiles: string[] = [];
        const mismatchedFiles: string[] = [];
        const invalidFiles: string[] = [];
        const emptyMaskFiles: string[] = [];
        let appliedCount = 0;

        for (const f of segMaskFiles) {
          const labelId = TOTALSEG_NAME_TO_ID.get(normalizeLabelKey(f.name));
          if (!labelId) {
            unknownFiles.push(f.name);
            continue;
          }

          let maskData: ArrayLike<number> | null = null;
          let maskDims: [number, number, number] | null = null;
          try {
            const parsedMask = await readNiftiMaskData(f);
            maskData = parsedMask.values;
            maskDims = parsedMask.dims;
          } catch {
            invalidFiles.push(f.name);
            continue;
          }

          if (!maskData || !maskDims) {
            invalidFiles.push(f.name);
            continue;
          }

          if (
            maskDims[0] !== fullDims[0] ||
            maskDims[1] !== fullDims[1] ||
            maskDims[2] !== fullDims[2]
          ) {
            mismatchedFiles.push(f.name);
            continue;
          }

          const N = maskData.length;
          const chunk = 1_000_000;
          let writtenForMask = 0;
          for (let i = 0; i < N; i += chunk) {
            const end = Math.min(N, i + chunk);
            for (let j = i; j < end; j++) {
              const value = Number(maskData[j] ?? 0);
              if (Number.isFinite(value) && value !== 0) {
                mergedBuffer[j] = labelId;
                writtenForMask += 1;
              }
            }
            await new Promise((r) => setTimeout(r, 0));
          }

          if (writtenForMask === 0) {
            emptyMaskFiles.push(f.name);
            continue;
          }

          appliedCount += 1;
        }

        if (!appliedCount) {
          throw new Error("Nepodarilo sa naplnit labelmap z mask suborov.");
        }

        if (unknownFiles.length || mismatchedFiles.length || invalidFiles.length) {
          const parts = [] as string[];
          if (unknownFiles.length) parts.push(`nezname masky: ${unknownFiles.slice(0, 4).join(", ")}`);
          if (mismatchedFiles.length)
            parts.push(`nesedia rozmery: ${mismatchedFiles.slice(0, 4).join(", ")}`);
          if (invalidFiles.length)
            parts.push(`neplatny NIfTI: ${invalidFiles.slice(0, 4).join(", ")}`);
          if (emptyMaskFiles.length)
            parts.push(`prazdne masky: ${emptyMaskFiles.slice(0, 4).join(", ")}`);
          setError(`Niektore masky sa nepodarilo nacitat (${parts.join("; ")}).`);
        }

        // Commit the merged buffer to the labelmap's underlying slice images.
        fullLabelmap.voxelManager?.setCompleteScalarDataArray?.(mergedBuffer);
        mergedMaskHasData = true;

        fullSegVolumeRef.current = fullLabelmap;
      } else {
        // Full TotalSeg volume.
        const fullSeg = await volumeLoader.createAndCacheVolume(SEG_FULL_VOLUME_ID, {
          imageIds: segImageIds,
        });
        await fullSeg.load();
        fullSegVolumeRef.current = fullSeg;
      }

      // Sanity checks: size match + non-zero labels
      try {
        const segVol = fullSegVolumeRef.current;
        const segDims = getDimensions(segVol);
        const segData = getScalarData(segVol);
        if (!segVol || !segDims || !segData) {
          throw new Error("Segmentation data sa nepodarilo precitat.");
        }

        if (
          baseDims &&
          (segDims[0] !== baseDims[0] ||
            segDims[1] !== baseDims[1] ||
            segDims[2] !== baseDims[2])
        ) {
          throw new Error(
            `Segmentation rozmery nesedia s CT (CT ${baseDims.join("x")} vs SEG ${segDims.join("x")}).`
          );
        }

        if (segMaskFiles.length && !mergedMaskHasData) {
          throw new Error("Segmentation neobsahuje ziadne nenulove labely.");
        }

        const { hasNonZero, min, max } = await inspectSegmentationData(segData);

        if (!segMaskFiles.length && (!hasNonZero || !isFinite(min) || !isFinite(max))) {
          throw new Error("Segmentation neobsahuje ziadne nenulove labely.");
        }
      } catch (e: any) {
        throw new Error(e?.message ?? "Segmentation data nevyhovuju.");
      }

      // Derived labelmap overlay.
      const derived = await volumeLoader.createAndCacheDerivedLabelmapVolume(currentCtVolumeId, {
        volumeId: SEG_SELECTED_LABELMAP_VOLUME_ID,
      });
      await derived.load?.();
      derivedLabelmapVolumeRef.current = derived;

      if (cancelled) return;

      // Zaregistruj segmentation (labelmap representation).
      await segmentation.addSegmentations(
        [
        {
          segmentationId: SEGMENTATION_ID,
          representation: {
            type: csToolsEnums.SegmentationRepresentations.Labelmap,
            data: {
              volumeId: SEG_SELECTED_LABELMAP_VOLUME_ID,
            },
          },
        },
        ],
        true
      );

      const waitForViewports = async () => {
        for (let attempt = 0; attempt < 20; attempt += 1) {
          if (cancelled) return null;
          const re = getRenderingEngine(renderingEngineId ?? toolset.renderingEngineId);
          const ready =
            !!re && viewportIds.every((vpId) => !!re.getViewport(vpId));
          if (ready) return re;
          await new Promise((r) => setTimeout(r, 100));
        }
        return null;
      };

      const re = await waitForViewports();
      if (!re) {
        throw new Error("Viewporty nie su pripravene pre segmentation overlay.");
      }

      const LABELMAP = csToolsEnums.SegmentationRepresentations.Labelmap;

      // Pridaj overlay do všetkých viewportov (vrátane 3D).
      for (const vpId of viewportIds) {
        try {
          try {
            segmentation.removeLabelmapRepresentation?.(vpId, SEGMENTATION_ID, true);
          } catch {
          }

          if (segmentation.addLabelmapRepresentationToViewport) {
            await segmentation.addLabelmapRepresentationToViewport(vpId, [
              {
                segmentationId: SEGMENTATION_ID,
                type: LABELMAP,
              },
            ]);
          } else {
            await segmentation.addSegmentationRepresentations(vpId, [
              {
                segmentationId: SEGMENTATION_ID,
                type: LABELMAP,
              },
            ]);
          }

          try {
            segmentation.activeSegmentation?.setActiveSegmentation?.(
              vpId,
              SEGMENTATION_ID
            );
          } catch {
          }
        } catch {
          throw new Error("Nepodarilo sa pripojit segmentation overlay k viewportu.");
        }
      }

      activeSegmentationIdRef.current = SEGMENTATION_ID;

      try {
        segmentation.segmentIndex?.setActiveSegmentIndex?.(SEGMENTATION_ID, 1);
      } catch {
      }

      // Default: vypni všetko, čakáme na výber.
      try {
        const d = getScalarData(derivedLabelmapVolumeRef.current);
        if (d) d.fill(0);
      } catch {
      }

      try {
        segmentation.triggerSegmentationEvents?.triggerSegmentationDataModified?.(
          SEGMENTATION_ID
        );
      } catch {
      }

      try {
        const re = getRenderingEngine(renderingEngineId ?? toolset.renderingEngineId);
        re?.renderViewports?.(viewportIds);
      } catch {
      }
    };

    void init().catch((e) => {
      setError(e?.message ?? "Chyba pri inicializácii segmentation overlay.");
    });

    return () => {
      cancelled = true;
    };
  }, [imageIds, segImageIds, segMaskFiles, canMpr, viewports, renderingEngineId, toolset.renderingEngineId, currentCtVolumeId]);

  const applyLabelToOverlay = async (label: number | null) => {
    try {
      const fullSeg = fullSegVolumeRef.current;
      const derived = derivedLabelmapVolumeRef.current;
      if (!fullSeg || !derived) return;

      const fullData = getScalarData(fullSeg);
      if (!fullData) return;
      const N = fullData.length;

      // Build a fresh local buffer; setCompleteScalarDataArray commits it slice-by-slice.
      // Direct writes to getCompleteScalarDataArray()'s return value are discarded (it's a copy).
      const derivedBuffer = new Uint8Array(N);

      if (pickMode === "all") {
        for (let j = 0; j < N; j++) derivedBuffer[j] = fullData[j];
      } else if (label) {
        const chunk = 1_000_000;
        for (let i = 0; i < N; i += chunk) {
          const end = Math.min(N, i + chunk);
          for (let j = i; j < end; j++) {
            if (fullData[j] === label) derivedBuffer[j] = 1;
          }
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      // else: label is null → derivedBuffer stays all zeros (clear overlay)

      derived.voxelManager?.setCompleteScalarDataArray?.(derivedBuffer);

      try {
        segmentation.triggerSegmentationEvents?.triggerSegmentationDataModified?.(
          SEGMENTATION_ID
        );
      } catch {
      }

      try {
        const re = getRenderingEngine(renderingEngineId ?? toolset.renderingEngineId);
        re?.renderViewports?.(viewports.map((v) => v.id));
      } catch {
      }
    } catch {
    }
  };

  // Keď zmeníš label alebo režim, prepočítaj overlay.
  useEffect(() => {
    if (!segImageIds.length && !segMaskFiles.length) return;
    void applyLabelToOverlay(selectedLabel);
  }, [selectedLabel, pickMode, segMaskFiles.length, segImageIds.length]);

  // Klik do viewportu: nájdi label v full segmentation a nastav ho.
  useEffect(() => {
    if (!renderingEngineId) return;
    const re = getRenderingEngine(renderingEngineId);
    const vpId = activeViewportId ?? viewports[0]?.id;
    const vp: any = vpId ? re?.getViewport(vpId) : null;
    const el = (vp?.element as HTMLDivElement | undefined) ?? null;
    activeViewportElRef.current = el;
  }, [activeViewportId, renderingEngineId, viewports]);

  useEffect(() => {
    if (!segImageIds.length && !segMaskFiles.length) return;

    const el = activeViewportElRef.current;
    if (!el) return;

    const onClick = async (ev: MouseEvent) => {
      try {
        const re = getRenderingEngine(renderingEngineId ?? toolset.renderingEngineId);
        if (!re) return;

        const vpId = activeViewportId ?? viewports[0]?.id;
        const vp: any = vpId ? re.getViewport(vpId) : null;
        if (!vp?.canvasToWorld) return;

        const rect = el.getBoundingClientRect();
        const x = ev.clientX - rect.left;
        const y = ev.clientY - rect.top;
        const world = vp.canvasToWorld([x, y]);
        if (!Array.isArray(world) || world.length < 3) return;

        const fullSeg = fullSegVolumeRef.current;
        if (!fullSeg) return;
        const data = getScalarData(fullSeg);
        const dims = getDimensions(fullSeg);
        if (!data || !dims) return;

        const w2i = fullSeg?.imageData?.worldToIndex || fullSeg?.worldToIndex;
        if (typeof w2i !== "function") return;
        const ijk = w2i.call(fullSeg?.imageData ?? fullSeg, world);
        if (!Array.isArray(ijk) || ijk.length < 3) return;

        const i = clampInt(ijk[0], 0, dims[0] - 1);
        const j = clampInt(ijk[1], 0, dims[1] - 1);
        const k = clampInt(ijk[2], 0, dims[2] - 1);
        const idx = i + j * dims[0] + k * dims[0] * dims[1];
        const label = Number(data[idx] ?? 0);

        if (label > 0) setSelectedLabel(label);
      } catch {
      }
    };

    el.addEventListener("click", onClick);
    return () => el.removeEventListener("click", onClick);
  }, [activeViewportId, renderingEngineId, segImageIds, toolset.renderingEngineId, viewports]);

  const selectedLabelName =
    selectedLabel != null ? TOTALSEG_LABELS[selectedLabel] ?? `label_${selectedLabel}` : null;

  return (
    <div
      className={`${card} h-full min-h-0 overflow-hidden`}
      style={{ display: "grid", gridTemplateColumns: "360px 56px 1fr" }}
    >
      <div className="h-full min-h-0 overflow-auto border-r border-white/10 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-zinc-50">Education. Learning</div>
            <div className="mt-1 text-xs text-zinc-400">
              CT + TotalSegmentator overlay. Vyber orgán, alebo klikni priamo do obrazu.
            </div>
          </div>
          <span className="rounded-md border border-white/10 bg-black/20 px-2 py-1 text-[11px] text-zinc-300">
            Demo
          </span>
        </div>

        {error ? (
          <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
            {error}
          </div>
        ) : null}

        <div className="mt-5 flex flex-col gap-3">
          <div className="text-xs font-semibold text-zinc-300">CT dataset</div>

          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} onClick={loadDemoCt} disabled={isLoadingCt}>
              Načítať CT demo
            </button>
            <label className={btn}>
              Nahrať CT (.zip/.dcm/.nii/.nii.gz)
              <input
                type="file"
                accept=".zip,.dcm,.nii,.nii.gz,application/zip,application/gzip,application/octet-stream"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onCtUpload(f);
                }}
              />
            </label>
          </div>

          <div className="mt-1 text-xs text-zinc-400">
            Zabudované validné demo: <span className="font-mono">public/learning/case01/ct.nii.gz</span>
          </div>

          {seriesList.length > 1 ? (
            <div>
              <div className="mt-2 text-xs text-zinc-400">Séria</div>
              <select
                className={field}
                value={selectedSeries?.seriesInstanceUid ?? ""}
                onChange={(e) => {
                  const uid = e.target.value;
                  const found = seriesList.find((s) => s.seriesInstanceUid === uid) ?? null;
                  setSelectedSeries(found);
                  setImageIds(found ? sortSeriesImageIds(found) : []);
                }}
              >
                {seriesList.map((s) => (
                  <option key={s.seriesInstanceUid} value={s.seriesInstanceUid}>
                    {(s.modality ? `${s.modality} ` : "") +
                      `(${s.instances.length}) ` +
                      s.seriesInstanceUid}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>

        <div className="mt-6 flex flex-col gap-3">
          <div className="text-xs font-semibold text-zinc-300">TotalSegmentator</div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={btn}
              onClick={loadDemoSeg}
              disabled={!imageIds.length || isLoadingSeg}
              title={!imageIds.length ? "Najprv načítaj CT" : ""}
            >
              Načítať seg demo
            </button>
            <label className={btn}>
              Nahrať seg (.nii/.nii.gz)
              <input
                type="file"
                multiple
                accept=".nii,.nii.gz,.zip,application/zip,application/gzip,application/octet-stream"
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  if (files.length) void onSegFilesUpload(files);
                }}
              />
            </label>
          </div>

          <div className="mt-1 text-xs text-zinc-400">
            Ak máš multi-label NIfTI (jediný súbor s indexami), toto je presne ono.
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs font-semibold text-zinc-300">Výber orgánu</div>
            <div className="flex items-center gap-2 text-xs text-zinc-300">
              <label className="inline-flex items-center gap-2">
                <input
                  type="radio"
                  name="pickmode"
                  checked={pickMode === "single"}
                  onChange={() => setPickMode("single")}
                />
                Iba vybraný
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="radio"
                  name="pickmode"
                  checked={pickMode === "all"}
                  onChange={() => setPickMode("all")}
                />
                Všetko
              </label>
            </div>
          </div>

          <input
            className={field}
            placeholder="Hľadaj (napr. liver, heart, 51)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            disabled={!hasSegmentation}
          />

          <div className="max-h-[42vh] overflow-auto rounded-xl border border-white/10 bg-black/10">
            {filteredLabelOptions.map((o) => {
              const active = o.id === selectedLabel;
              return (
                <button
                  key={o.id}
                  type="button"
                  className={
                    "w-full px-3 py-2 text-left text-sm transition border-b border-white/5 last:border-b-0 " +
                    (active ? "bg-white/[0.10]" : "hover:bg-white/[0.06]")
                  }
                  onClick={() => setSelectedLabel(o.id)}
                  disabled={!hasSegmentation}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-zinc-100">{o.name}</div>
                    <div className="text-xs text-zinc-400">{o.id}</div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="text-xs text-zinc-400">
            Aktívne: {selectedLabelName ?? "nič"}
          </div>

          <div className="text-xs text-zinc-400">
            Zabudované validné demo: <span className="font-mono">public/learning/case01/seg_multilabel.nii.gz</span>
          </div>
        </div>
      </div>

      <div className="border-r border-white/10 p-2">
        <LearningToolbar toolGroupId={LEARNING_VOLUME_TOOLGROUP.toolGroupId} />
      </div>

      <div className="h-full min-h-0">
        {!imageIds.length ? (
          <div className="h-full flex items-center justify-center text-sm text-zinc-400">
            Najprv načítaj CT. Potom môžeš pridať TotalSegmentator segmentation.
          </div>
        ) : (
          <TestingViewer
            key={currentCtVolumeId}
            imageIds={imageIds}
            activeToolset={toolset}
            onViewportInfo={(info) => {
              if (info.renderingEngineId) setRenderingEngineId(info.renderingEngineId);
            }}
            onViewportActivated={onViewportActivated}
          />
        )}
      </div>
    </div>
  );
}
