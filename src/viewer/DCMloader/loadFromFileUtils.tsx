import { metaData } from "@cornerstonejs/core";
import cornerstoneDICOMImageLoader from "@cornerstonejs/dicom-image-loader";
import JSZip from "jszip";
import { createNiftiImageIdsAndCacheMetadata } from "@cornerstonejs/nifti-volume-loader";
/**
 * preloads imageIds metadata in memory
 **/
async function prefetchMetadataInformation(imageIdsToPrefetch: string | any[]) {
  for (let i = 0; i < imageIdsToPrefetch.length; i++) {
    await cornerstoneDICOMImageLoader.wadouri.loadImage(imageIdsToPrefetch[i])
      .promise;
  }
}

function getFrameInformation(imageId: string | string[]) {
  if (imageId.includes("wadors:")) {
    const frameIndex = imageId.indexOf("/frames/");
    const imageIdFrameless =
      frameIndex > 0 ? imageId.slice(0, frameIndex + 8) : imageId;
    return {
      frameIndex,
      imageIdFrameless,
    };
  } else {
    const frameIndex = imageId.indexOf("&frame=");
    let imageIdFrameless =
      frameIndex > 0 ? imageId.slice(0, frameIndex + 7) : imageId;
    if (!imageIdFrameless.includes("&frame=")) {
      imageIdFrameless = imageIdFrameless + "&frame=";
    }
    return {
      frameIndex,
      imageIdFrameless,
    };
  }
}
/**
 * Receives a list of imageids possibly referring to multiframe dicom images
 * and returns a list of imageid where each imageid referes to one frame.
 * For each imageId representing a multiframe image with n frames,
 * it will create n new imageids, one for each frame, and returns the new list of imageids
 * If a particular imageid no refer to a mutiframe image data, it will be just copied into the new list
 * @returns new list of imageids where each imageid represents a frame
 */
function convertMultiframeImageIds(imageIds: any) {
  const newImageIds: any[] = [];
  imageIds.forEach((imageId: any) => {
    const { imageIdFrameless } = getFrameInformation(imageId);
    const instanceMetaData = metaData.get("multiframeModule", imageId);
    if (
      instanceMetaData &&
      instanceMetaData.NumberOfFrames &&
      instanceMetaData.NumberOfFrames > 1
    ) {
      const NumberOfFrames = instanceMetaData.NumberOfFrames;
      for (let i = 0; i < NumberOfFrames; i++) {
        const newImageId = `${imageIdFrameless}${i + 1}`;
        newImageIds.push(newImageId);
      }
    } else {
      newImageIds.push(imageId);
    }
  });
  return newImageIds;
}

async function extractImagesFromZip(zipBlob: File): Promise<File[]> {
  const zip = new JSZip();
  const zipContent = await zip.loadAsync(zipBlob);

  const extractedFiles: File[] = [];

  for (const fileName in zipContent.files) {
    const zipFile = zipContent.files[fileName];

    // Skip directories or hidden files
    if (
      zipFile.dir ||
      fileName.startsWith("__MACOSX") ||
      fileName.startsWith(".")
    ) {
      continue;
    }

    // Extract the file as a Blob
    const fileBlob = await zipFile.async("blob");
    const file = new File([fileBlob], fileName, { type: fileBlob.type });

    extractedFiles.push(file);
  }

  return extractedFiles;
}

async function readHead(file: File, bytes = 512): Promise<Uint8Array> {
  const buf = await file.slice(0, bytes).arrayBuffer();
  return new Uint8Array(buf);
}

function isNiftiHeader(buf: Uint8Array): boolean {
  if (buf.length < 4) return false;
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const little = dv.getInt32(0, true);
  const big = dv.getInt32(0, false);
  return little === 348 || big === 348;
}

function isGzip(buf: Uint8Array): boolean {
  return buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
}

async function isLikelyGitLfsPointer(file: File): Promise<boolean> {
  const head = await file.slice(0, 256).text();
  return head.includes("version https://git-lfs.github.com/spec/v1");
}

async function isLikelyNifti(file: File): Promise<boolean> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".nii") || name.endsWith(".nii.gz")) return true;

  const head = await readHead(file, 512);
  if (isNiftiHeader(head)) return true;

  // Allow gzip-encoded NIfTI even when extension/MIME are unreliable.
  if (name.endsWith(".gz") && isGzip(head)) return true;

  return false;
}

async function normalizeNiftiFileForLoader(file: File): Promise<File> {
  const lowerName = file.name.toLowerCase();

  if (!lowerName.endsWith(".nii.gz")) {
    return file;
  }

  // Some datasets are named *.nii.gz but contain raw NIfTI bytes (not gzip).
  // In that case, skip decompression and pass it as .nii.
  const head = await readHead(file, 8);
  if (!isGzip(head)) {
    return new File([await file.arrayBuffer()], file.name.replace(/\.gz$/i, ""), {
      type: "application/octet-stream",
    });
  }

  if (typeof DecompressionStream === "undefined") {
    throw new Error(
      "This browser does not support DecompressionStream for uploaded .nii.gz files."
    );
  }

  const decompressedStream = file.stream().pipeThrough(
    new DecompressionStream("gzip")
  );
  const decompressedBuffer = await new Response(decompressedStream).arrayBuffer();
  const rawNiftiName = file.name.replace(/\.gz$/i, "");

  return new File([decompressedBuffer], rawNiftiName, {
    type: "application/octet-stream",
  });
}

async function createNiftiImageIdsFromFile(file: File): Promise<string[]> {
  if (await isLikelyGitLfsPointer(file)) {
    throw new Error(
      `${file.name} is a Git LFS pointer, not real binary data. Download the actual .nii/.nii.gz file.`
    );
  }

  const normalizedNiftiFile = await normalizeNiftiFileForLoader(file);
  const url = URL.createObjectURL(normalizedNiftiFile);

  try {
    return await createNiftiImageIdsAndCacheMetadata({ url });
  } catch {
    throw new Error(
      `NIfTI could not be loaded (${file.name}). The file is likely corrupted, incomplete, or not a valid NIfTI.`
    );
  }
}

const addFile = async (file: File): Promise<string[]> => {
  const likelyNifti = await isLikelyNifti(file);
  if (likelyNifti) {
    return createNiftiImageIdsFromFile(file);
  }

  if (await isLikelyGitLfsPointer(file)) {
    throw new Error(
      `${file.name} is a Git LFS pointer, not real binary data. Download the actual .nii/.nii.gz file.`
    );
  }

  try {
    const imageId = cornerstoneDICOMImageLoader.wadouri.fileManager.add(file);
    await prefetchMetadataInformation([imageId]);
    const stack = convertMultiframeImageIds([imageId]);
    return stack;
  } catch (e: any) {
    throw new Error(`${file.name} is not a valid DICOM or NIfTI file.`);
  }
};

const handleFileUpload = async (file: File): Promise<string[]> => {
  if (!file) return [];
  const imageIds: string[] = [];

  try {
    if (
      file.type.includes("zip") &&
      file.type !== "application/x-gzip" &&
      file.type !== "application/gzip"
    ) {
      const files = await extractImagesFromZip(file as File);
      for (const f of files) {
        const imageId = await addFile(f);
        imageIds.push(...imageId);
      }
    } else {
      const imageId = await addFile(file as File);
      imageIds.push(...imageId);
    }
  } catch (error) {
    console.error(`Error processing the file ${file.name}`, error);
    throw error;
  }

  return imageIds;
};

export {
  convertMultiframeImageIds,
  prefetchMetadataInformation,
  extractImagesFromZip,
  addFile,
  createNiftiImageIdsFromFile,
  handleFileUpload,
};
