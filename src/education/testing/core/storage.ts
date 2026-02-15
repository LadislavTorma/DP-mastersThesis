import type { ReferenceEntry, SubmissionEntry } from "./types";

type ReferenceMap = Record<string, Record<string, ReferenceEntry>>;
type SubmissionMap = Record<string, Record<string, SubmissionEntry>>;

const makeReferencesKey = (testKey: string) => `dp.testing.v1.references.${testKey}`;
const makeSubmissionsKey = (testKey: string) => `dp.testing.v1.submissions.${testKey}`;

function safeParseObject<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as T;
  } catch {
    return null;
  }
}

export function loadReference(testKey: string, caseId: string, taskId: string): ReferenceEntry | undefined {
  const all = safeParseObject<ReferenceMap>(localStorage.getItem(makeReferencesKey(testKey))) ?? {};
  return all?.[caseId]?.[taskId];
}

export function saveReference(testKey: string, caseId: string, taskId: string, ref: ReferenceEntry) {
  const key = makeReferencesKey(testKey);
  const all = safeParseObject<ReferenceMap>(localStorage.getItem(key)) ?? {};
  if (!all[caseId]) all[caseId] = {};
  all[caseId][taskId] = ref;
  localStorage.setItem(key, JSON.stringify(all, null, 2));
}

export function loadSubmission(testKey: string, caseId: string, taskId: string): SubmissionEntry | undefined {
  const all = safeParseObject<SubmissionMap>(localStorage.getItem(makeSubmissionsKey(testKey))) ?? {};
  return all?.[caseId]?.[taskId];
}

export function saveSubmission(testKey: string, caseId: string, taskId: string, submission: SubmissionEntry) {
  const key = makeSubmissionsKey(testKey);
  const all = safeParseObject<SubmissionMap>(localStorage.getItem(key)) ?? {};
  if (!all[caseId]) all[caseId] = {};
  all[caseId][taskId] = submission;
  localStorage.setItem(key, JSON.stringify(all, null, 2));
}

// Optional helpers (not required by contract)
export function loadAllReferences(testKey: string): ReferenceMap {
  return safeParseObject<ReferenceMap>(localStorage.getItem(makeReferencesKey(testKey))) ?? {};
}

export function loadAllSubmissions(testKey: string): SubmissionMap {
  return safeParseObject<SubmissionMap>(localStorage.getItem(makeSubmissionsKey(testKey))) ?? {};
}
