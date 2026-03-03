export type SegmentationReferenceEntry = {
  voxelCount: number;
  centroidMm: [number, number, number] | null;
  acceptedVolumeTolerancePct?: number;
  acceptedCentroidToleranceMm?: number;
};

type ReferenceMap = Record<string, Record<string, SegmentationReferenceEntry>>;

const storageKey = (testId: string) => `dp.segmentationTest.v1.references.${testId}`;

export function loadSegmentationReferences(testId: string): ReferenceMap {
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

export function saveSegmentationReference(
  testId: string,
  caseId: string,
  taskId: string,
  ref: SegmentationReferenceEntry
) {
  const all = loadSegmentationReferences(testId);
  if (!all[caseId]) all[caseId] = {};
  all[caseId][taskId] = ref;
  localStorage.setItem(storageKey(testId), JSON.stringify(all, null, 2));
}

export function clearSegmentationReferences(testId: string) {
  localStorage.removeItem(storageKey(testId));
}

export function downloadSegmentationReferences(testId: string) {
  const all = loadSegmentationReferences(testId);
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
  if (!parsed || typeof parsed !== "object") throw new Error("Neplatny JSON format.");
  localStorage.setItem(storageKey(testId), JSON.stringify(parsed, null, 2));
}
