import type { MeasuringTestDefinition } from "./measuringTestConfig";
import {
  clearReferencesRemote,
  fetchReferencesMap,
  importReferencesRemote,
  upsertReference,
} from "../testing/core/referencesApi";

export type StoredReference = {
  toolKey: string;
  value: number;
  unit: string;
  acceptedTolerance?: number;
  acceptedLocationToleranceMm?: number;
  referenceCompositeDataUrl?: string;
  pointsWorld?: number[][];
  viewportOrientation?: "AXIAL" | "SAGITTAL" | "CORONAL" | "UNKNOWN";
  viewportId?: string;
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

export type ReferenceMap = Record<string, Record<string, StoredReference>>;
// caseId -> taskId -> reference

const storageKey = (testId: string) => `dp.measuringTest.v1.references.${testId}`;

export function loadReferencesFromCache(test: MeasuringTestDefinition): ReferenceMap {
  try {
    const raw = localStorage.getItem(storageKey(test.testId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as ReferenceMap;
  } catch {
    return {};
  }
}

export async function loadReferences(test: MeasuringTestDefinition): Promise<ReferenceMap> {
  try {
    const remote = await fetchReferencesMap<StoredReference>("MEASURING", test.testId);
    localStorage.setItem(storageKey(test.testId), JSON.stringify(remote, null, 2));
    return remote;
  } catch {
    return loadReferencesFromCache(test);
  }
}

export async function saveReference(
  test: MeasuringTestDefinition,
  caseId: string,
  taskId: string,
  ref: StoredReference
) {
  const all = loadReferencesFromCache(test);
  if (!all[caseId]) all[caseId] = {};
  all[caseId][taskId] = ref;
  localStorage.setItem(storageKey(test.testId), JSON.stringify(all, null, 2));

  try {
    await upsertReference("MEASURING", test.testId, caseId, taskId, ref);
  } catch (error) {
    throw new Error(
      `Saved locally, but database save failed: ${
        error instanceof Error ? error.message : "Unknown error"
      }`
    );
  }
}

export async function clearReferences(test: MeasuringTestDefinition) {
  try {
    await clearReferencesRemote("MEASURING", test.testId);
  } catch {
    // ignore and clear local cache anyway
  }
  localStorage.removeItem(storageKey(test.testId));
}

export async function downloadReferencesJson(test: MeasuringTestDefinition) {
  const all = await loadReferences(test);
  const blob = new Blob([JSON.stringify(all, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${test.testId}.references.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export async function importReferencesJsonFile(
  test: MeasuringTestDefinition,
  file: File
) {
  const txt = await file.text();
  const parsed = JSON.parse(txt);
  if (!parsed || typeof parsed !== "object") throw new Error("Invalid JSON format.");
  localStorage.setItem(storageKey(test.testId), JSON.stringify(parsed, null, 2));

  try {
    await importReferencesRemote("MEASURING", test.testId, parsed as Record<string, Record<string, StoredReference>>);
  } catch (error) {
    throw new Error(
      `Imported locally, but database import failed: ${
        error instanceof Error ? error.message : "Unknown error"
      }`
    );
  }
}

export type ReferenceEntry = {
  toolKey: string;
  value: number;
  unit: string;
  acceptedTolerance?: number;
  acceptedLocationToleranceMm?: number;
  referenceCompositeDataUrl?: string;
  pointsWorld?: number[][];
  viewportOrientation?: string;
  viewportId?: string;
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
