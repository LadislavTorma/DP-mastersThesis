import { useEffect, useMemo, useRef, useState } from "react";
import {
  extractImagesFromZip,
  handleFileUpload,
} from "../viewer/DCMloader/loadFromFileUtils";
import { getRenderingEngine, volumeLoader } from "@cornerstonejs/core";
import { segmentation, Enums as csToolsEnums } from "@cornerstonejs/tools";
import {
  buildSeriesIndex,
  pickDefaultSeries,
  sortSeriesImageIds,
  type SeriesRecord,
} from "../viewer/study/studyManager";
import {
  TOTALSEG_LABEL_OPTIONS,
  TOTALSEG_LABELS,
  TOTALSEG_LABELS_LATIN,
} from "./totalsegLabels";
import LearningToolbar from "./LearningToolbar";
import TestingViewer from "./testing/core/TestingViewer";
import {
  LEARNING_NIFTI_VOLUME_ID,
  LEARNING_VOLUME_ID,
  LEARNING_VOLUME_TOOLGROUP,
  useLearningToolset,
} from "./testing/learning/LearningToolset";
import { getScalarData } from "./testing/segmentation/segmentationUtils";
import { readNiftiMaskData, resolveAssetUrl } from "./learning/niftiUtils";
import {
  clampInt,
  getDimensions,
  inspectSegmentationData,
} from "./learning/segmentationDataUtils";
import { btnClass, cardClass, fieldClass } from "../styles/commonClasses";

// Full Totalseg segmentation loaded as a volume from NIfTI.
const SEG_FULL_VOLUME_ID = "nifti:totalsegFull";

// Full labelmap merged from multiple mask files.
const SEG_FULL_LABELMAP_VOLUME_ID = "totalsegFullLabelmap";

// Derived labelmap volume rendered as overlay (typically only selected organ).
const SEG_SELECTED_LABELMAP_VOLUME_ID = "totalsegSelectedLabelmap";

// Segmentation ID v Cornerstone Tools state.
const SEGMENTATION_ID = "totalsegSelected";

// UI tokens
const card = cardClass;
const btn = btnClass;
const field = "w-full " + fieldClass;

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

const DEMO_CASE_PATH = "learning/s0042";
const DEMO_CT_PATH = `${DEMO_CASE_PATH}/ct.nii.gz`;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchAssetBlobViaXhr(url: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url, true);
    xhr.responseType = "blob";
    xhr.timeout = 60_000;

    xhr.onload = () => {
      const status = xhr.status;
      if (status >= 200 && status < 300 && xhr.response instanceof Blob && xhr.response.size > 0) {
        resolve(xhr.response);
        return;
      }
      reject(new Error(`XHR failed (${status}) for ${url}.`));
    };

    xhr.onerror = () => reject(new Error(`XHR network error for ${url}.`));
    xhr.onabort = () => reject(new Error(`XHR aborted for ${url}.`));
    xhr.ontimeout = () => reject(new Error(`XHR timeout for ${url}.`));

    xhr.send();
  });
}

async function fetchAssetBlobWithRetry(assetPath: string, retries = 3): Promise<Blob> {
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const cacheBuster = `_t=${Date.now()}_${attempt}`;
    const sep = assetPath.includes("?") ? "&" : "?";
    const url = resolveAssetUrl(attempt === 0 ? assetPath : `${assetPath}${sep}${cacheBuster}`);

    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`Failed to fetch ${assetPath} (${res.status}).`);
      }

      const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
      if (contentType.includes("text/html")) {
        throw new Error(`Server returned HTML instead of binary for ${assetPath}.`);
      }

      const blob = await res.blob();
      if (!blob.size) {
        throw new Error(`Received empty response for ${assetPath}.`);
      }

      return blob;
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await sleep(250 * (attempt + 1));
      }
    }
  }

  const fallbackUrl = resolveAssetUrl(`${assetPath}${assetPath.includes("?") ? "&" : "?"}_xhr=${Date.now()}`);
  try {
    return await fetchAssetBlobViaXhr(fallbackUrl);
  } catch (xhrError) {
    if (lastError instanceof Error) {
      throw new Error(`${lastError.message} Fallback failed: ${(xhrError as Error).message}`);
    }
    throw xhrError;
  }
}

export default function EducationLearningPage() {
  const [imageIds, setImageIds] = useState<string[]>([]);
  const [seriesList, setSeriesList] = useState<SeriesRecord[]>([]);
  const [selectedSeries, setSelectedSeries] = useState<SeriesRecord | null>(null);

  const [segImageIds, setSegImageIds] = useState<string[]>([]);
  const [segMaskFiles, setSegMaskFiles] = useState<File[]>([]);

  const [isLoadingCt, setIsLoadingCt] = useState(false);
  const [isLoadingSeg, setIsLoadingSeg] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [pickMode, setPickMode] = useState<LabelPickMode>("single");
  const [query, setQuery] = useState("");
  const [selectedLabel, setSelectedLabel] = useState<number | null>(null);

  const activeSegmentationIdRef = useRef<string | null>(null);
  const segLoadVersionRef = useRef(0);
  const organMaskFileCacheRef = useRef<Map<number, File>>(new Map());

  // Cache volume objects to avoid unnecessary reload on every click.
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

  const filteredLabelOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return TOTALSEG_LABEL_OPTIONS;
    return TOTALSEG_LABEL_OPTIONS.filter((o) =>
      `${o.id} ${o.name} ${o.englishName}`.toLowerCase().includes(q)
    );
  }, [query]);

  const onViewportActivated = (viewportId?: string) => {
    setActiveViewportId(viewportId ?? null);
  };

  const loadDemoCt = async () => {
    setError(null);
    setInfo(null);
    setIsLoadingCt(true);
    try {
      const blob = await fetchAssetBlobWithRetry(DEMO_CT_PATH, 3);
      const file = new File([blob], "ct.nii.gz", { type: "application/gzip" });
      const ids = await handleFileUpload(file);

      if (!ids?.length) throw new Error("DICOM demo is empty or could not be processed.");

      const list = buildSeriesIndex(ids);
      setSeriesList(list);

      const picked = pickDefaultSeries(list);
      if (picked) {
        setSelectedSeries(picked);
        setImageIds(sortSeriesImageIds(picked));
      } else {
        // NIfTI demo may not produce a DICOM-style series index; use all IDs directly.
        setSelectedSeries(null);
        setImageIds(ids);
      }
    } catch (e: any) {
      setInfo(null);
      setError(e?.message ?? "Error loading DICOM demo.");
    } finally {
      setIsLoadingCt(false);
    }
  };

  const loadDemoSegForLabel = async (labelId: number) => {
    const organName = TOTALSEG_LABELS[labelId];
    if (!organName) {
      setInfo(null);
      setError("Invalid organ for segmentation loading.");
      return;
    }

    const cached = organMaskFileCacheRef.current.get(labelId);
    if (cached) {
      setSegImageIds([]);
      setSegMaskFiles([cached]);
      return;
    }

    setError(null);
    setInfo(null);
    setIsLoadingSeg(true);
    try {
      const segPath = `${DEMO_CASE_PATH}/segmentations/${organName}.nii.gz`;
      const url = resolveAssetUrl(segPath);
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Failed to load segmentation for ${organName} (${res.status}).`);
      }
      const blob = await res.blob();
      const file = new File([blob], `${organName}.nii.gz`, { type: "application/gzip" });

      organMaskFileCacheRef.current.set(labelId, file);
      setSegMaskFiles([]);
      setSegImageIds([]);
      setSegMaskFiles([file]);
    } catch (e: any) {
      setInfo(null);
      setError(e?.message ?? "Error loading organ segmentation.");
    } finally {
      setIsLoadingSeg(false);
    }
  };

  const onSelectOrgan = async (labelId: number) => {
    const isTogglingOff = pickMode === "single" && selectedLabel === labelId;
    setPickMode("single");

    if (isTogglingOff) {
      setSelectedLabel(null);
      return;
    }

    setSelectedLabel(labelId);
    if (!imageIds.length) return;

    const hasSegVolumeLoaded = !!fullSegVolumeRef.current;
    const hasSegImageIdsLoaded = segImageIds.length > 0;
    const hasMultipleMaskFilesLoaded = segMaskFiles.length > 1;
    const hasSameSingleMaskLoaded =
      segMaskFiles.length === 1 &&
      TOTALSEG_NAME_TO_ID.get(normalizeLabelKey(segMaskFiles[0].name)) === labelId;

    // If full/multi segmentation is already loaded, just filter overlay in-place.
    if (
      hasSegVolumeLoaded ||
      hasSegImageIdsLoaded ||
      hasMultipleMaskFilesLoaded ||
      hasSameSingleMaskLoaded
    ) {
      return;
    }

    await loadDemoSegForLabel(labelId);
  };

  const loadAllDemoSegmentations = async () => {
    if (!imageIds.length) return;

    setError(null);
    setInfo(null);
    setIsLoadingSeg(true);
    try {
      const labelEntries = Object.entries(TOTALSEG_LABELS).map(([id, organName]) => ({
        labelId: Number(id),
        organName,
      }));

      const loadedMaskFiles: File[] = [];
      const missingMaskNames: string[] = [];
      const failedMaskNames: string[] = [];

      for (const entry of labelEntries) {
        const cached = organMaskFileCacheRef.current.get(entry.labelId);
        if (cached) {
          loadedMaskFiles.push(cached);
          continue;
        }

        const segPath = `${DEMO_CASE_PATH}/segmentations/${entry.organName}.nii.gz`;
        const url = resolveAssetUrl(segPath);
        try {
          const res = await fetch(url);

          if (!res.ok) {
            if (res.status === 404) {
              missingMaskNames.push(entry.organName);
              continue;
            }
            failedMaskNames.push(`${entry.organName} (${res.status})`);
            continue;
          }

          const blob = await res.blob();
          const file = new File([blob], `${entry.organName}.nii.gz`, {
            type: "application/gzip",
          });

          organMaskFileCacheRef.current.set(entry.labelId, file);
          loadedMaskFiles.push(file);
        } catch {
          failedMaskNames.push(entry.organName);
        }
      }

      if (!loadedMaskFiles.length) {
        throw new Error("Failed to load any segmentations.");
      }

      setSegImageIds([]);
      setSegMaskFiles(loadedMaskFiles);
      setPickMode("all");
      setSelectedLabel(null);

      if (missingMaskNames.length || failedMaskNames.length) {
        const parts: string[] = [];
        if (missingMaskNames.length) {
          parts.push(`missing: ${missingMaskNames.length}`);
        }
        if (failedMaskNames.length) {
          parts.push(`failed fetch: ${failedMaskNames.length}`);
        }
        setInfo(
          `Some masks could not be loaded (${parts.join(", ")}). Loaded: ${loadedMaskFiles.length}.`
        );
      }
    } catch (e: any) {
      setInfo(null);
      setError(e?.message ?? "Error loading all segmentations.");
    } finally {
      setIsLoadingSeg(false);
    }
  };

  const onCtUpload = async (file: File) => {
    setError(null);
    setInfo(null);
    setIsLoadingCt(true);
    try {
      const ids = await handleFileUpload(file);
      if (!ids?.length) throw new Error("file is empty or could not be processed.");

      const list = buildSeriesIndex(ids);
      setSeriesList(list);

      const picked = pickDefaultSeries(list);
      if (picked) {
        setSelectedSeries(picked);
        setImageIds(sortSeriesImageIds(picked));
      } else {
        // For NIfTI uploads without series metadata, fall back to raw IDs.
        setSelectedSeries(null);
        setImageIds(ids);
      }
    } catch (e: any) {
      setInfo(null);
      setError(e?.message ?? "Error uploading file.");
    } finally {
      setIsLoadingCt(false);
    }
  };

  const onSegUpload = async (file: File) => {
    setError(null);
    setInfo(null);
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
          throw new Error("No .nii/.nii.gz files found in ZIP.");
        }

        if (niftiFiles.length === 1) {
          const ids = await handleFileUpload(niftiFiles[0]);
          if (!ids?.length)
            throw new Error("Segmentation file is empty or could not be processed.");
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
            throw new Error("Segmentation file is empty or could not be processed.");
          setSegMaskFiles([]);
          setSegImageIds(ids);
        }
      }
    } catch (e: any) {
      setInfo(null);
      setError(e?.message ?? "Error uploading segmentation.");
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
    setInfo(null);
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
      setInfo(null);
      setError(e?.message ?? "Failed to upload segmentation files.");
    } finally {
      setIsLoadingSeg(false);
    }
  };

  // When series changes, clean up state and segmentation.
  useEffect(() => {
    setSelectedLabel(null);
    setSegImageIds([]);
    setSegMaskFiles([]);
  }, [selectedSeries?.seriesInstanceUid]);

  // Initialize Totalseg overlay.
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
      const segVersion = ++segLoadVersionRef.current;
      const fullSegVolumeId = segMaskFiles.length
        ? `${SEG_FULL_LABELMAP_VOLUME_ID}_${segVersion}`
        : `${SEG_FULL_VOLUME_ID}_${segVersion}`;
      const selectedLabelmapVolumeId = `${SEG_SELECTED_LABELMAP_VOLUME_ID}_${segVersion}`;
      const segmentationId = `${SEGMENTATION_ID}_${segVersion}`;

      // Base CT volume.
      const baseVolume = await volumeLoader.createAndCacheVolume(currentCtVolumeId, { imageIds });
      await baseVolume.load();
      const baseDims = getDimensions(baseVolume);

      if (segMaskFiles.length) {
        const fullLabelmap = await volumeLoader.createAndCacheDerivedLabelmapVolume(
          currentCtVolumeId,
          { volumeId: fullSegVolumeId }
        );
        await fullLabelmap.load?.();
        const fullDims = getDimensions(fullLabelmap);
        if (!fullDims) {
          throw new Error("Failed to load labelmap data for masks.");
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
          throw new Error("Failed to populate labelmap from mask files.");
        }

        if (unknownFiles.length || mismatchedFiles.length || invalidFiles.length) {
          const parts = [] as string[];
          if (unknownFiles.length) parts.push(`unknown masks: ${unknownFiles.slice(0, 4).join(", ")}`);
          if (mismatchedFiles.length)
            parts.push(`dimension mismatch: ${mismatchedFiles.slice(0, 4).join(", ")}`);
          if (invalidFiles.length)
            parts.push(`invalid NIfTI: ${invalidFiles.slice(0, 4).join(", ")}`);
          if (emptyMaskFiles.length)
            parts.push(`empty masks: ${emptyMaskFiles.slice(0, 4).join(", ")}`);
          setInfo(`Some masks could not be loaded (${parts.join("; ")}).`);
        }

        // Commit the merged buffer to the labelmap's underlying slice images.
        fullLabelmap.voxelManager?.setCompleteScalarDataArray?.(mergedBuffer);
        mergedMaskHasData = true;

        fullSegVolumeRef.current = fullLabelmap;
      } else {
        // Full TotalSeg volume.
        const fullSeg = await volumeLoader.createAndCacheVolume(fullSegVolumeId, {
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
          throw new Error("Failed to read segmentation data.");
        }

        if (
          baseDims &&
          (segDims[0] !== baseDims[0] ||
            segDims[1] !== baseDims[1] ||
            segDims[2] !== baseDims[2])
        ) {
          throw new Error(
            `Segmentation dimensions mismatch with Dicom (Dicom ${baseDims.join("x")} vs SEG ${segDims.join("x")}).`
          );
        }

        if (segMaskFiles.length && !mergedMaskHasData) {
          throw new Error("Segmentation neobsahuje ziadne nenulove labely.");
        }

        const { hasNonZero, min, max } = await inspectSegmentationData(segData);

        if (!segMaskFiles.length && (!hasNonZero || !isFinite(min) || !isFinite(max))) {
          throw new Error("Segmentation contains no non-zero labels.");
        }
      } catch (e: any) {
        throw new Error(e?.message ?? "Segmentation data is invalid.");
      }

      // Derived labelmap overlay.
      const derived = await volumeLoader.createAndCacheDerivedLabelmapVolume(currentCtVolumeId, {
        volumeId: selectedLabelmapVolumeId,
      });
      await derived.load?.();
      derivedLabelmapVolumeRef.current = derived;

      if (cancelled) return;

      // Register segmentation (labelmap representation).
      await segmentation.addSegmentations(
        [
        {
          segmentationId,
          representation: {
            type: csToolsEnums.SegmentationRepresentations.Labelmap,
            data: {
              volumeId: selectedLabelmapVolumeId,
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
        throw new Error("Viewports are not ready for segmentation overlay.");
      }

      const LABELMAP = csToolsEnums.SegmentationRepresentations.Labelmap;

      // Add overlay to all viewports (including 3D).
      for (const vpId of viewportIds) {
        try {
          try {
            segmentation.removeLabelmapRepresentation?.(vpId, segmentationId, true);
          } catch {
          }

          if (segmentation.addLabelmapRepresentationToViewport) {
            await segmentation.addLabelmapRepresentationToViewport(vpId, [
              {
                segmentationId,
                type: LABELMAP,
              },
            ]);
          } else {
            await segmentation.addSegmentationRepresentations(vpId, [
              {
                segmentationId,
                type: LABELMAP,
              },
            ]);
          }

          try {
            segmentation.activeSegmentation?.setActiveSegmentation?.(
              vpId,
              segmentationId
            );
          } catch {
          }
        } catch {
          throw new Error("Failed to attach segmentation overlay to viewport.");
        }
      }

      activeSegmentationIdRef.current = segmentationId;

      try {
        segmentation.segmentIndex?.setActiveSegmentIndex?.(segmentationId, 1);
      } catch {
      }

      // Default: disable all, waiting for selection.
      try {
        const d = getScalarData(derivedLabelmapVolumeRef.current);
        if (d) d.fill(0);
      } catch {
      }

      try {
        segmentation.triggerSegmentationEvents?.triggerSegmentationDataModified?.(
          segmentationId
        );
      } catch {
      }

      try {
        const re = getRenderingEngine(renderingEngineId ?? toolset.renderingEngineId);
        re?.renderViewports?.(viewportIds);
      } catch {
      }

      // If user already selected an organ while overlay was initializing,
      // apply it once more now that derived labelmap is ready.
      await applyLabelToOverlay(selectedLabel);
    };

    void init().catch((e) => {
      setInfo(null);
      setError(e?.message ?? "Error initializing segmentation overlay.");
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
        const activeSegmentationId = activeSegmentationIdRef.current;
        if (!activeSegmentationId) return;
        segmentation.triggerSegmentationEvents?.triggerSegmentationDataModified?.(
          activeSegmentationId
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

  // When label or mode changes, recompute overlay.
  useEffect(() => {
    if (!segImageIds.length && !segMaskFiles.length) return;
    void applyLabelToOverlay(selectedLabel);
  }, [selectedLabel, pickMode, segMaskFiles.length, segImageIds.length]);

  // Click in viewport: find label in full segmentation and set it.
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
    selectedLabel != null
      ? TOTALSEG_LABELS_LATIN[selectedLabel] ?? TOTALSEG_LABELS[selectedLabel] ?? `label_${selectedLabel}`
      : null;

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
              Dicom + TotalSegmentator overlay. Select organ, or click directly on the image.
            </div>
          </div>
        </div>

        {error ? (
          <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
            {error}
          </div>
        ) : null}

        {!error && info ? (
          <div className="mt-4 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-sm text-sky-200">
            {info}
          </div>
        ) : null}

        <div className="mt-5 flex flex-col gap-3">
          <div className="text-xs font-semibold text-zinc-300">dataset</div>

          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} onClick={loadDemoCt} disabled={isLoadingCt}>
              Load DICOM demo
            </button>
            <label className={btn}>
              Upload dataset (.zip/.dcm/.nii/.nii.gz)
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

          {seriesList.length > 1 ? (
            <div>
              <div className="mt-2 text-xs text-zinc-400">Series</div>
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
              onClick={() => {
                void loadAllDemoSegmentations();
              }}
              disabled={!imageIds.length || isLoadingSeg}
              title={!imageIds.length ? "First load Dicom" : ""}
            >
              Load all segmentation demo
            </button>
            <label className={btn}>
              Upload segmentation (.nii/.nii.gz)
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

        </div>

        <div className="mt-6 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs font-semibold text-zinc-300">Select organ</div>
            <div className="flex items-center gap-2 text-xs text-zinc-300">
              <label className="inline-flex items-center gap-2">
                <input
                  type="radio"
                  name="pickmode"
                  checked={pickMode === "single"}
                  onChange={() => setPickMode("single")}
                />
                If selected
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="radio"
                  name="pickmode"
                  checked={pickMode === "all"}
                  onChange={() => setPickMode("all")}
                />
                All
              </label>
            </div>
          </div>

          <input
            className={field}
            placeholder="Search (e.g. liver, heart, 51)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            disabled={!imageIds.length}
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
                  onClick={() => {
                    void onSelectOrgan(o.id);
                  }}
                  disabled={!imageIds.length || isLoadingSeg}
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
            Active: {selectedLabelName ?? "none"}
          </div>

          <div className="text-xs text-zinc-400">
            Built-in valid demo: <span className="font-mono">public/learning/s0042/segmentations/*.nii.gz</span>
          </div>
        </div>
      </div>

      <div className="border-r border-white/10 p-2">
        <LearningToolbar toolGroupId={LEARNING_VOLUME_TOOLGROUP.toolGroupId} />
      </div>

      <div className="h-full min-h-0">
        {!imageIds.length ? (
          <div className="h-full flex items-center justify-center text-sm text-zinc-400">
            First load Dicom. Then you can add TotalSegmentator segmentation.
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
