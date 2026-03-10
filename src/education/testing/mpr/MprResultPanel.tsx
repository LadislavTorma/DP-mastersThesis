import type { MprTask } from "./mprConfig";
import type { MprReferenceEntry } from "./mprStorage";
import type { MprCandidate, StepResult } from "./useMprSession";
import { formatPoint, normalDiffDeg, originDiffMm } from "../measuring/mpr";
import { scorePlanePose, type PlanePose } from "./mprPlaneScoring";

type Plane = { viewportId: string; origin: number[] | null; normal: number[] | null };

export default function MprResultPanel({
  helpSectionClass,
  stepResult,
  activeTask,
  refForActive,
  resultCandidate,
  activeViewportId,
  resultScreenshots,
  isShowingReferencePreview,
  isReferencePreviewAnimating,
  onExportPdf,
  onApplyReference,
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
  isShowingReferencePreview?: boolean;
  isReferencePreviewAnimating?: boolean;
  onExportPdf?: () => void;
  onApplyReference?: () => void;
}) {
  const toPose = (plane?: { origin: number[] | null; normal: number[] | null } | null): PlanePose | null => {
    if (!plane?.origin || !plane?.normal || plane.origin.length < 3 || plane.normal.length < 3) {
      return null;
    }

    return {
      p: [Number(plane.origin[0]), Number(plane.origin[1]), Number(plane.origin[2])],
      n: [Number(plane.normal[0]), Number(plane.normal[1]), Number(plane.normal[2])],
    };
  };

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

  const planeScores = mprViewportIds
    .map((vpId) => {
      const refPlane = refMpr.get(vpId);
      const candPlane = candMpr.get(vpId);
      const refPose = toPose(refPlane);
      const candPose = toPose(candPlane);
      if (!refPose || !candPose) {
        return null;
      }

      try {
        return scorePlanePose(refPose, candPose, {
          tolAngleDeg: mprNormalTolDeg,
          tolShiftMm: mprOriginTolMm,
        });
      } catch {
        return null;
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const overallScore =
    planeScores.length > 0
      ? planeScores.reduce((sum, item) => sum + item.score, 0) / planeScores.length
      : null;

  return (
    <>
      {refForActive ? null : (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
          Missing reference MPR configuration.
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

        <div className="rounded-lg border border-white/10 bg-black/30 p-3">
          <div className="text-xs uppercase tracking-wide text-zinc-400">Plane score</div>
          <div className="mt-1 text-2xl font-semibold text-zinc-50">
            {overallScore !== null ? `${overallScore.toFixed(1)}%` : "n/a"}
          </div>
          <div className="mt-1 text-xs text-zinc-400">
            70% rotation + 30% in-plane shift relative to the reference plane.
          </div>
        </div>

        <div className="grid gap-2 rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-zinc-200">
          <div className="text-sm font-semibold text-zinc-100">MPR planes</div>
          {mprViewportIds.map((vpId) => {
            const refPlane = refMpr.get(vpId);
            const candPlane = candMpr.get(vpId);
            const originDiff = originDiffMm(refPlane?.origin ?? null, candPlane?.origin ?? null);
            const normalDiff = normalDiffDeg(refPlane?.normal ?? null, candPlane?.normal ?? null);
            const refPose = toPose(refPlane);
            const candPose = toPose(candPlane);
            const score =
              refPose && candPose
                ? (() => {
                    try {
                      return scorePlanePose(refPose, candPose, {
                        tolAngleDeg: mprNormalTolDeg,
                        tolShiftMm: mprOriginTolMm,
                      });
                    } catch {
                      return null;
                    }
                  })()
                : null;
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
                <div className="text-zinc-500">Ref normal: {formatPoint(refPlane?.normal ?? undefined)}</div>
                <div className="mt-1 text-sm font-medium text-sky-200">
                  Score: {score ? `${score.score.toFixed(1)}%` : "n/a"}
                </div>
                <div className={originOk ? "text-emerald-200" : originOk === false ? "text-red-200" : "text-zinc-400"}>
                  Shift diff: {score ? `${score.shiftErrMm.toFixed(2)} mm` : originDiff !== null ? `${originDiff.toFixed(2)} mm` : "n/a"} (tol {mprOriginTolMm} mm)
                </div>
                <div className={normalOk ? "text-emerald-200" : normalOk === false ? "text-red-200" : "text-zinc-400"}>
                  Angle diff: {score ? `${score.angleErrDeg.toFixed(2)}°` : normalDiff !== null ? `${normalDiff.toFixed(2)}°` : "n/a"} (tol {mprNormalTolDeg}°)
                </div>
                <div className="text-zinc-400">
                  Partial: angle {score ? `${(score.sAngle * 100).toFixed(1)}%` : "n/a"}, shift {score ? `${(score.sShift * 100).toFixed(1)}%` : "n/a"}
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid gap-2 rounded-lg border border-white/10 bg-black/30 p-2">
          <div className="text-sm font-semibold text-zinc-100">Visual comparison</div>
          {isReferencePreviewAnimating ? (
            <div className="rounded-md border border-amber-400/20 bg-amber-500/10 p-2 text-xs text-amber-100">
              An animated transition between your solution and the reference is in progress.
            </div>
          ) : null}
          {isShowingReferencePreview ? (
            <div className="rounded-md border border-sky-400/20 bg-sky-500/10 p-2 text-xs text-sky-100">
              The viewer is currently showing the reference setup. Use the button below to restore your original solution.
            </div>
          ) : null}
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
                  The screenshot will be available after you submit a solution.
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
                  The reference screenshot is not available.
                </div>
              )}
            </div>
          </div>
        </div>

        {onApplyReference || onExportPdf ? (
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {onApplyReference ? (
              <button
                type="button"
                onClick={onApplyReference}
                disabled={isReferencePreviewAnimating}
                className={
                  "w-full rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-sm text-sky-100 hover:bg-sky-500/20" +
                  (isReferencePreviewAnimating ? " cursor-wait opacity-60" : "")
                }
              >
                {isReferencePreviewAnimating
                  ? "Animating transition..."
                  : isShowingReferencePreview
                    ? "Restore original solution"
                    : "Switch to reference"}
              </button>
            ) : null}

            {onExportPdf ? (
              <button
                type="button"
                onClick={onExportPdf}
                className="w-full rounded-lg border border-white/10 bg-white/10 px-3 py-2 text-sm text-zinc-100 hover:bg-white/20"
              >
                Export results (PDF)
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  );
}
