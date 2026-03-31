import {
  clearReferencesRemote,
  fetchReferencesMap,
  importReferencesRemote,
  upsertReference,
} from "../core/referencesApi";

export type MprReferenceEntry = {
  viewportId?: string;
  viewportOrientation?: "AXIAL" | "SAGITTAL" | "CORONAL" | "UNKNOWN";
  mprOriginToleranceMm?: number;
  mprNormalToleranceDeg?: number;
  referenceCompositeDataUrl?: string;
  mprPlanes?: {
    viewportId: string;
    origin: number[] | null;
    normal: number[] | null;
  }[];
  viewportCameras?: {
    viewportId: string;
    focalPoint: number[] | null;
    position: number[] | null;
    viewPlaneNormal: number[] | null;
    viewUp: number[] | null;
    parallelScale?: number | null;
  }[];
};

type ReferenceMap = Record<string, Record<string, MprReferenceEntry>>;

const storageKey = (testId: string) => `dp.mprTest.v1.references.${testId}`;

export function loadMprReferencesFromCache(testId: string): ReferenceMap {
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

export async function loadMprReferences(testId: string): Promise<ReferenceMap> {
  try {
    const remote = await fetchReferencesMap<MprReferenceEntry>("MPR", testId);
    localStorage.setItem(storageKey(testId), JSON.stringify(remote, null, 2));
    return remote;
  } catch {
    return loadMprReferencesFromCache(testId);
  }
}

export async function saveMprReference(
  testId: string,
  caseId: string,
  taskId: string,
  ref: MprReferenceEntry
) {
  const all = loadMprReferencesFromCache(testId);
  if (!all[caseId]) all[caseId] = {};
  all[caseId][taskId] = ref;
  localStorage.setItem(storageKey(testId), JSON.stringify(all, null, 2));

  try {
    await upsertReference("MPR", testId, caseId, taskId, ref);
  } catch (error) {
    throw new Error(
      `Saved locally, but database save failed: ${
        error instanceof Error ? error.message : "Unknown error"
      }`
    );
  }
}

export async function clearMprReferences(testId: string) {
  try {
    await clearReferencesRemote("MPR", testId);
  } catch {
    // ignore and clear local cache anyway
  }
  localStorage.removeItem(storageKey(testId));
}

export async function downloadMprReferences(testId: string) {
  const all = await loadMprReferences(testId);
  const blob = new Blob([JSON.stringify(all, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${testId}.references.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export async function importMprReferencesFile(testId: string, file: File) {
  const txt = await file.text();
  const parsed = JSON.parse(txt);
  if (!parsed || typeof parsed !== "object") throw new Error("Invalid JSON format.");
  localStorage.setItem(storageKey(testId), JSON.stringify(parsed, null, 2));

  try {
    await importReferencesRemote("MPR", testId, parsed as Record<string, Record<string, MprReferenceEntry>>);
  } catch (error) {
    throw new Error(
      `Imported locally, but database import failed: ${
        error instanceof Error ? error.message : "Unknown error"
      }`
    );
  }
}
