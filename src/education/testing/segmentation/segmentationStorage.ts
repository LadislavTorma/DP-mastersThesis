import {
  clearReferencesRemote,
  fetchReferencesMap,
  importReferencesRemote,
  upsertReference,
} from "../core/referencesApi";

export type SegmentationReferenceEntry = {
  voxelCount: number;
  centroidMm: [number, number, number] | null;
  acceptedVolumeTolerancePct?: number;
  acceptedCentroidToleranceMm?: number;
};

type ReferenceMap = Record<string, Record<string, SegmentationReferenceEntry>>;

const storageKey = (testId: string) => `dp.segmentationTest.v1.references.${testId}`;

export function loadSegmentationReferencesFromCache(testId: string): ReferenceMap {
  try {
    const raw = localStorage.getItem(storageKey(testId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as ReferenceMap;
  } catch {
    return {};
  }
}

export async function loadSegmentationReferences(testId: string): Promise<ReferenceMap> {
  try {
    const remote = await fetchReferencesMap<SegmentationReferenceEntry>("SEGMENTATION", testId);
    localStorage.setItem(storageKey(testId), JSON.stringify(remote, null, 2));
    return remote;
  } catch {
    return loadSegmentationReferencesFromCache(testId);
  }
}

export async function saveSegmentationReference(
  testId: string,
  caseId: string,
  taskId: string,
  ref: SegmentationReferenceEntry
) {
  const all = loadSegmentationReferencesFromCache(testId);
  if (!all[caseId]) all[caseId] = {};
  all[caseId][taskId] = ref;
  localStorage.setItem(storageKey(testId), JSON.stringify(all, null, 2));

  try {
    await upsertReference("SEGMENTATION", testId, caseId, taskId, ref);
  } catch (error) {
    throw new Error(
      `Saved locally, but database save failed: ${
        error instanceof Error ? error.message : "Unknown error"
      }`
    );
  }
}

export async function clearSegmentationReferences(testId: string) {
  try {
    await clearReferencesRemote("SEGMENTATION", testId);
  } catch {
    // ignore and clear local cache anyway
  }
  localStorage.removeItem(storageKey(testId));
}

export async function downloadSegmentationReferences(testId: string) {
  const all = await loadSegmentationReferences(testId);
  const blob = new Blob([JSON.stringify(all, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${testId}.references.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export async function importSegmentationReferencesFile(testId: string, file: File) {
  const txt = await file.text();
  const parsed = JSON.parse(txt);
  if (!parsed || typeof parsed !== "object") throw new Error("Invalid JSON format.");
  localStorage.setItem(storageKey(testId), JSON.stringify(parsed, null, 2));

  try {
    await importReferencesRemote("SEGMENTATION", testId, parsed as Record<string, Record<string, SegmentationReferenceEntry>>);
  } catch (error) {
    throw new Error(
      `Imported locally, but database import failed: ${
        error instanceof Error ? error.message : "Unknown error"
      }`
    );
  }
}
