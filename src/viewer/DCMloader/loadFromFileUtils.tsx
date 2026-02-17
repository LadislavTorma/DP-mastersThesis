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

const addFile = async (file: File): Promise<string[]> => {
  const name = file.name.toLowerCase();
  const isNiftiName = name.endsWith(".nii") || name.endsWith(".nii.gz");
  const isNiftiType =
    file.type === "" ||
    file.type === "application/x-gzip" ||
    file.type === "application/gzip" ||
    file.type === "application/octet-stream";

  if (isNiftiName || isNiftiType) {
    try {
      const imageIds = await createNiftiImageIdsAndCacheMetadata({
        url: URL.createObjectURL(file),
      });
      return imageIds;
    } catch (e) {
      console.log("Not a NIfTI file", e);
    }
  }

  try {
    const imageId = cornerstoneDICOMImageLoader.wadouri.fileManager.add(file);
    await prefetchMetadataInformation([imageId]);
    const stack = convertMultiframeImageIds([imageId]);
    return stack;
  } catch (e) {
    console.log("Not a DICOM image", e);
  }

  return [];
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
  }

  return imageIds;
};

export {
  convertMultiframeImageIds,
  prefetchMetadataInformation,
  extractImagesFromZip,
  addFile,
  handleFileUpload,
};
