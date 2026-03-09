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

export function loadMprReferences(testId: string): ReferenceMap {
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

export function saveMprReference(
  testId: string,
  caseId: string,
  taskId: string,
  ref: MprReferenceEntry
) {
  const all = loadMprReferences(testId);
  if (!all[caseId]) all[caseId] = {};
  all[caseId][taskId] = ref;
  localStorage.setItem(storageKey(testId), JSON.stringify(all, null, 2));
}

export function clearMprReferences(testId: string) {
  localStorage.removeItem(storageKey(testId));
}

export function downloadMprReferences(testId: string) {
  const all = loadMprReferences(testId);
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
  if (!parsed || typeof parsed !== "object") throw new Error("Neplatny JSON format.");
  localStorage.setItem(storageKey(testId), JSON.stringify(parsed, null, 2));
}
