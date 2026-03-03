import type { MprTask } from "./mprConfig";
import type { MprReferenceEntry } from "./mprStorage";
import type { MprCandidate, StepResult } from "./useMprSession";
import { formatPoint, normalDiffDeg, originDiffMm } from "../measuring/mpr";

type Plane = { viewportId: string; origin: number[] | null; normal: number[] | null };

export default function MprResultPanel({
  helpSectionClass,
  stepResult,
  activeTask,
  refForActive,
  resultCandidate,
  activeViewportId,
  resultScreenshots,
  onExportPdf,
}: {
  helpSectionClass: string;
  stepResult: StepResult;
  activeTask: MprTask;
  refForActive?: MprReferenceEntry;
  resultCandidate: MprCandidate | null;
  activeViewportId?: string;
  resultScreenshots?: {
    yourSolutionUrl?: string;
    referenceSolutionUrl?: string;
  };
  onExportPdf?: () => void;
}) {
  const toPlaneMap = (planes?: Plane[]) => {
    const map = new Map<string, { origin: number[] | null; normal: number[] | null }>();
    (planes ?? []).forEach((p) => map.set(p.viewportId, { origin: p.origin, normal: p.normal }));
    return map;
  };

  const mprViewportIds = ["CT_AXIAL", "CT_SAGITTAL", "CT_CORONAL"];
  const refMpr = toPlaneMap(refForActive?.mprPlanes as Plane[] | undefined);
  const candMpr = toPlaneMap(resultCandidate?.mprPlanes as Plane[] | undefined);

  const mprOriginTolMm =
    typeof refForActive?.mprOriginToleranceMm === "number"
      ? refForActive.mprOriginToleranceMm
      : activeTask.mprOriginToleranceMm;
  const mprNormalTolDeg =
    typeof refForActive?.mprNormalToleranceDeg === "number"
      ? refForActive.mprNormalToleranceDeg
      : activeTask.mprNormalToleranceDeg;

  return (
    <>
      {refForActive ? null : (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
          Chyba referencne MPR nastavenie.
        </div>
      )}

      <div className={helpSectionClass + " grid gap-3"}>
        <div className="flex items-center justify-between">
          <div className="font-semibold text-zinc-100">Result</div>
          <div className={stepResult.passed ? "text-emerald-200" : "text-red-200"}>
            {stepResult.passed ? "OK" : "FAIL"}
          </div>
        </div>
        {stepResult.message ? <div className="text-sm text-zinc-300">{stepResult.message}</div> : null}

        <div className="grid gap-2 rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-zinc-200">
          <div className="text-sm font-semibold text-zinc-100">MPR roviny</div>
          {mprViewportIds.map((vpId) => {
            const refPlane = refMpr.get(vpId);
            const candPlane = candMpr.get(vpId);
            const originDiff = originDiffMm(refPlane?.origin ?? null, candPlane?.origin ?? null);
            const normalDiff = normalDiffDeg(refPlane?.normal ?? null, candPlane?.normal ?? null);
            const originOk = originDiff !== null ? originDiff <= mprOriginTolMm : null;
            const normalOk = normalDiff !== null ? normalDiff <= mprNormalTolDeg : null;
            const highlight = activeViewportId === vpId;

            return (
              <div
                key={vpId}
                className={
                  "rounded-lg border border-white/10 bg-black/30 p-2" +
                  (highlight ? " ring-2 ring-white/20 border-white/30" : "")
                }
              >
                <div className="text-xs text-zinc-300">{vpId}</div>
                <div className="text-zinc-200">Origin: {formatPoint(candPlane?.origin ?? undefined)}</div>
                <div className="text-zinc-200">Normal: {formatPoint(candPlane?.normal ?? undefined)}</div>
                <div className="text-zinc-500">Ref origin: {formatPoint(refPlane?.origin ?? undefined)}</div>
                <div className={originOk ? "text-emerald-200" : originOk === false ? "text-red-200" : "text-zinc-400"}>
                  Origin diff: {originDiff !== null ? `${originDiff.toFixed(2)} mm` : "n/a"} (tol {mprOriginTolMm} mm)
                </div>
                <div className={normalOk ? "text-emerald-200" : normalOk === false ? "text-red-200" : "text-zinc-400"}>
                  Normal diff: {normalDiff !== null ? `${normalDiff.toFixed(2)}°` : "n/a"} (tol {mprNormalTolDeg}°)
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid gap-2 rounded-lg border border-white/10 bg-black/30 p-2">
          <div className="text-sm font-semibold text-zinc-100">Vizualne porovnanie</div>
          <div className="grid grid-cols-1 gap-2">
            <div className="rounded-lg border border-white/10 bg-black/40 p-2">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-300">Your solution</div>
              {resultScreenshots?.yourSolutionUrl ? (
                <img
                  src={resultScreenshots.yourSolutionUrl}
                  alt="Your solution"
                  className="h-auto w-full rounded-md border border-white/10"
                />
              ) : (
                <div className="rounded-md border border-dashed border-white/10 p-3 text-xs text-zinc-500">
                  Screenshot nebude dostupny, kym neodosles riesenie.
                </div>
              )}
            </div>

            <div className="rounded-lg border border-white/10 bg-black/40 p-2">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-300">Reference solution</div>
              {resultScreenshots?.referenceSolutionUrl ? (
                <img
                  src={resultScreenshots.referenceSolutionUrl}
                  alt="Reference solution"
                  className="h-auto w-full rounded-md border border-white/10"
                />
              ) : (
                <div className="rounded-md border border-dashed border-white/10 p-3 text-xs text-zinc-500">
                  Referencny screenshot nie je dostupny.
                </div>
              )}
            </div>
          </div>
        </div>

        {onExportPdf ? (
          <button
            type="button"
            onClick={onExportPdf}
            className="mt-2 w-full rounded-lg border border-white/10 bg-white/10 px-3 py-2 text-sm text-zinc-100 hover:bg-white/20"
          >
            Export výsledkov (PDF)
          </button>
        ) : null}
      </div>
    </>
  );
}
