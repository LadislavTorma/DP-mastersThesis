import { useCallback, useRef, useState } from "react";

import { addFile, extractImagesFromZip, handleFileUpload } from "../../../viewer/DCMloader/loadFromFileUtils";

export type DatasetLoadStatus = "idle" | "loading" | "ready" | "error";

function resolveAssetUrl(assetPath: string) {
  const base = import.meta.env.BASE_URL || "/";
  const baseUrl = new URL(base, window.location.origin);
  const normalized = assetPath.startsWith("/") ? assetPath.slice(1) : assetPath;
  return new URL(normalized, baseUrl).toString();
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchZipBlobWithFallback(
  url: string,
  opts?: { signal?: AbortSignal; retries?: number }
): Promise<{ blob: Blob; status: number; contentType: string; finalUrl: string; via: "fetch" | "xhr" }> {
  const retries = Math.max(0, opts?.retries ?? 1);

  let lastError: unknown = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const attemptUrl =
      attempt === 0
        ? url
        : `${url}${url.includes("?") ? "&" : "?"}_t=${Date.now()}_${attempt}`;

    try {
      const res = await fetch(attemptUrl, { cache: "no-store", signal: opts?.signal });
      const contentType = res.headers.get("content-type") ?? "";
      const blob = await res.blob();
      return { blob, status: res.status, contentType, finalUrl: attemptUrl, via: "fetch" };
    } catch (e) {
      lastError = e;
      if (opts?.signal?.aborted) throw e;
      if (attempt < retries) await sleep(250);
    }
  }

  return await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let lastLoaded = 0;
    let lastTotal = 0;
    let startedAt = 0;

    const onAbort = () => {
      try {
        xhr.abort();
      } catch {
        // ignore
      }
    };

    if (opts?.signal) {
      if (opts.signal.aborted) {
        reject(lastError ?? new DOMException("Aborted", "AbortError"));
        return;
      }
      opts.signal.addEventListener("abort", onAbort, { once: true });
    }

    xhr.open("GET", url, true);
    xhr.responseType = "blob";
    xhr.timeout = 120_000;

    xhr.onloadstart = () => {
      startedAt = performance.now();
    };

    xhr.onprogress = (evt) => {
      if (typeof evt.loaded === "number") lastLoaded = evt.loaded;
      if (typeof evt.total === "number") lastTotal = evt.total;
    };

    xhr.onload = () => {
      if (opts?.signal) opts.signal.removeEventListener("abort", onAbort);
      const status = xhr.status;
      const contentType = xhr.getResponseHeader("content-type") ?? "";
      const contentLengthHeader = xhr.getResponseHeader("content-length");
      const expectedBytes = contentLengthHeader ? Number(contentLengthHeader) : NaN;
      const blob = xhr.response;

      if (status >= 200 && status < 300 && blob instanceof Blob) {
        if (Number.isFinite(expectedBytes) && blob.size > 0 && blob.size !== expectedBytes) {
          reject(
            new Error(
              `XHR downloaded incomplete body (got=${blob.size}B, expected=${expectedBytes}B, progressLoaded=${lastLoaded}B, progressTotal=${lastTotal}B)`
            )
          );
          return;
        }
        resolve({ blob, status, contentType, finalUrl: url, via: "xhr" });
      } else {
        reject(
          new Error(
            `XHR failed (status=${status}, contentType=${contentType || "n/a"}, loaded=${lastLoaded}B, total=${lastTotal}B, ms=${startedAt ? Math.round(performance.now() - startedAt) : "n/a"}).`
          )
        );
      }
    };

    xhr.onabort = () => {
      if (opts?.signal) opts.signal.removeEventListener("abort", onAbort);
      reject(new DOMException("Aborted", "AbortError"));
    };

    xhr.ontimeout = () => {
      if (opts?.signal) opts.signal.removeEventListener("abort", onAbort);
      reject(
        new Error(
          `XHR timeout while downloading ZIP (loaded=${lastLoaded}B, total=${lastTotal}B, ms=${startedAt ? Math.round(performance.now() - startedAt) : "n/a"})`
        )
      );
    };

    xhr.onerror = () => {
      if (opts?.signal) opts.signal.removeEventListener("abort", onAbort);
      reject(
        new Error(
          `XHR network error while downloading ZIP (loaded=${lastLoaded}B, total=${lastTotal}B, ms=${startedAt ? Math.round(performance.now() - startedAt) : "n/a"})`
        )
      );
    };

    xhr.send();
  });
}

async function loadZipViaServerSideEntries(
  zipAssetPath: string,
  opts?: { signal?: AbortSignal }
): Promise<string[]> {
  const zipRel = zipAssetPath.startsWith("/") ? zipAssetPath.slice(1) : zipAssetPath;
  const indexUrl = new URL(`/__zip_index__/${zipRel}`, window.location.origin).toString();

  const indexRes = await fetch(indexUrl, { cache: "no-store", signal: opts?.signal });
  if (!indexRes.ok) {
    throw new Error(`ZIP index failed (HTTP ${indexRes.status})`);
  }

  const names = (await indexRes.json()) as string[];
  if (!Array.isArray(names) || names.length === 0) {
    throw new Error("ZIP index is empty");
  }

  const concurrency = 6;
  let nextIndex = 0;
  const allImageIds: string[] = [];

  const worker = async () => {
    while (true) {
      if (opts?.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const i = nextIndex++;
      if (i >= names.length) return;
      const name = names[i];
      const fileUrl = new URL(
        `/__zip_file__/${zipRel}?name=${encodeURIComponent(name)}`,
        window.location.origin
      ).toString();

      const res = await fetch(fileUrl, { cache: "no-store", signal: opts?.signal });
      if (!res.ok) continue;
      const blob = await res.blob();
      const f = new File([blob], name, { type: "" });
      const ids = await addFile(f);
      if (ids?.length) allImageIds.push(...ids);
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return allImageIds;
}

export function useDatasetLoader(params: {
  caseAssetPath: string;
  caseIdForFilename?: string;
}) {
  const { caseAssetPath, caseIdForFilename } = params;

  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  const [status, setStatus] = useState<DatasetLoadStatus>("idle");
  const [error, setError] = useState<string | undefined>(undefined);
  const [imageIds, setImageIds] = useState<string[]>([]);

  const reset = useCallback(() => {
    requestIdRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setStatus("idle");
    setError(undefined);
    setImageIds([]);
  }, []);

  const load = useCallback(async () => {
    const requestId = (requestIdRef.current += 1);
    setError(undefined);
    setStatus("loading");

    try {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const url = resolveAssetUrl(caseAssetPath);
      let ids: string[] = [];

      try {
        const { blob, status: httpStatus, contentType } = await fetchZipBlobWithFallback(url, {
          signal: controller.signal,
          retries: 2,
        });

        if (httpStatus < 200 || httpStatus >= 300) {
          throw new Error(
            `Dataset sa nenašiel (${httpStatus}). Skontroluj, či existuje ${caseAssetPath} v public priečinku.`
          );
        }

        if (contentType.includes("text/html")) {
          throw new Error(
            `Server vrátil HTML namiesto ZIPu (${url}). Skontroluj, či súbor existuje v public a či sa správne servuje.`
          );
        }

        const file = new File([blob], `${caseIdForFilename ?? "dataset"}.zip`, {
          type: "application/zip",
        });

        // Lightweight sanity check (optional)
        try {
          await extractImagesFromZip(file);
        } catch {
          // ignore
        }

        ids = await handleFileUpload(file);
      } catch {
        // Dev-server fallback: serve individual ZIP entries as small files.
        ids = await loadZipViaServerSideEntries(caseAssetPath, { signal: controller.signal });
      }

      if (!ids?.length) {
        throw new Error("Dataset je prázdny alebo sa nedal spracovať.");
      }

      if (requestIdRef.current !== requestId) return;
      setImageIds(ids);
      setStatus("ready");
    } catch (e: any) {
      if (e?.name === "AbortError") return;
      if (requestIdRef.current !== requestId) return;
      setStatus("error");
      setError(e?.message ?? "Chyba pri načítaní datasetu.");
    } finally {
      if (requestIdRef.current === requestId) {
        abortRef.current = null;
      }
    }
  }, [caseAssetPath, caseIdForFilename]);

  return { status, error, imageIds, load, reset };
}
