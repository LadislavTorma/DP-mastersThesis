import { api } from "dicomweb-client";
import cornerstoneDICOMImageLoader from "@cornerstonejs/dicom-image-loader";

type DicomTag = { Value?: unknown[] };
type InstanceMeta = Record<string, DicomTag>;

type Args = {
  StudyInstanceUID: string;
  SeriesInstanceUID?: string;
  SOPInstanceUID?: string | null;
  wadoRsRoot: string;
  client?: api.DICOMwebClient;
};

export default async function createImageIdsAndCacheMetaData({
  StudyInstanceUID,
  SeriesInstanceUID,
  SOPInstanceUID = null,
  wadoRsRoot,
  client,
}: Args): Promise<string[]> {
  const SOP_INSTANCE_UID = "00080018";
  const SERIES_INSTANCE_UID = "0020000E";

  const studySearchOptions: Record<string, unknown> = {
    studyInstanceUID: StudyInstanceUID,
    seriesInstanceUID: SeriesInstanceUID,
    withCredentials: true,
  };

  const dicomClient =
    client ?? new api.DICOMwebClient({ url: wadoRsRoot, singlepart: true });

  const instances: InstanceMeta[] = SeriesInstanceUID
    ? ((await dicomClient.retrieveSeriesMetadata(studySearchOptions as any)) as InstanceMeta[])
    : ((await dicomClient.retrieveStudyMetadata(studySearchOptions as any)) as InstanceMeta[]);

  const imageIds = instances
    .map((instanceMetaData) => {
      const seriesUid = instanceMetaData[SERIES_INSTANCE_UID]?.Value?.[0];
      const sopUid = instanceMetaData[SOP_INSTANCE_UID]?.Value?.[0];

      const seriesUidStr = (seriesUid ?? SeriesInstanceUID) as string | undefined;
      const sopUidStr = (SOPInstanceUID ?? sopUid) as string | undefined;

      if (!seriesUidStr || !sopUidStr) return null;

      const imageId =
        "wadors:" +
        wadoRsRoot +
        "/studies/" +
        StudyInstanceUID +
        "/series/" +
        seriesUidStr +
        "/instances/" +
        sopUidStr +
        "/frames/1";

      cornerstoneDICOMImageLoader.wadors.metaDataManager.add(imageId, instanceMetaData as any);
      return imageId;
    })
    .filter((x): x is string => typeof x === "string" && x.length > 0);

  return imageIds;
}
