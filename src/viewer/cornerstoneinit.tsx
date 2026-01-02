import { init as csRenderInit, imageLoader } from "@cornerstonejs/core";
import { init as csToolsInit } from "@cornerstonejs/tools";
import { init as dicomImageLoaderInit } from "@cornerstonejs/dicom-image-loader";
import {
  cornerstoneNiftiImageLoader,
  init as niftiVolumeLoaderInit,
} from "@cornerstonejs/nifti-volume-loader";
import { addToolsToCornerstone } from "./addToolsToCornerstone";

export async function cornerstoneInit() {
  await csRenderInit();
  await csToolsInit();
  dicomImageLoaderInit({
    beforeSend: function(xhr) {
      xhr.withCredentials = true;
    }
  });

  niftiVolumeLoaderInit();

  // @ts-ignore
  imageLoader.registerImageLoader("nifti", cornerstoneNiftiImageLoader);

  addToolsToCornerstone();
}
