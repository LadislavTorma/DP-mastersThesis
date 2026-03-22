import * as nifti from "nifti-reader-js";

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

export async function readNiftiMaskData(file: File): Promise<{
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

export function resolveAssetUrl(path: string) {
  const base = import.meta.env.BASE_URL || "/";
  const baseUrl = new URL(base, window.location.origin);
  const normalized = path.startsWith("/") ? path.slice(1) : path;
  return new URL(normalized, baseUrl).toString();
}