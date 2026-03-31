import { apiRequest } from "../../../api/http";

export type ReferenceModuleApi = "MEASURING" | "SEGMENTATION" | "MPR";

const TOKEN_KEY = "dp_auth_token";

function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function encodePart(value: string) {
  return encodeURIComponent(value);
}

export async function fetchReferencesMap<T>(
  moduleType: ReferenceModuleApi,
  testId: string
): Promise<Record<string, Record<string, T>>> {
  const token = getStoredToken();
  const data = await apiRequest<{ references: Record<string, Record<string, T>> }>(
    `/references/${encodePart(moduleType)}/${encodePart(testId)}`,
    { token }
  );
  return data.references ?? {};
}

export async function upsertReference<T>(
  moduleType: ReferenceModuleApi,
  testId: string,
  caseId: string,
  taskId: string,
  payload: T
): Promise<T> {
  const token = getStoredToken();
  const data = await apiRequest<{ reference: T }>(
    `/references/${encodePart(moduleType)}/${encodePart(testId)}/${encodePart(caseId)}/${encodePart(taskId)}`,
    {
      method: "PUT",
      token,
      body: { payload },
    }
  );
  return data.reference;
}

export async function clearReferencesRemote(
  moduleType: ReferenceModuleApi,
  testId: string
): Promise<void> {
  const token = getStoredToken();
  await apiRequest<{ ok: boolean }>(
    `/references/${encodePart(moduleType)}/${encodePart(testId)}`,
    {
      method: "DELETE",
      token,
    }
  );
}

export async function importReferencesRemote<T>(
  moduleType: ReferenceModuleApi,
  testId: string,
  references: Record<string, Record<string, T>>
): Promise<void> {
  const token = getStoredToken();
  await apiRequest<{ ok: boolean }>(
    `/references/${encodePart(moduleType)}/${encodePart(testId)}/import`,
    {
      method: "POST",
      token,
      body: { references },
    }
  );
}
