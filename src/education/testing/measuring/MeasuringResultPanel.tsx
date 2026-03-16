import type { ReferenceEntry } from "../../measuringTest/measuringTestStorage";
import type { MeasuringTask } from "./measuringConfig";
import type { MeasuringSubmittedCandidate, StepResult } from "./useMeasuringSession";
import { pointsMatchWithinTolerance } from "./measuringCandidate";
import { formatPoint, formatPoints, normalDiffDeg, originDiffMm } from "./mpr";

export default function MeasuringResultPanel({
  helpSectionClass,
  stepResult,
  activeTask,
  refForActive,
  resultCandidate,
  activeViewportId,
  resultScreenshots,
  isShowingReferencePreview,
  isReferencePreviewAnimating,
  onApplyReference,
  onExportPdf,
}: {
  helpSectionClass: string;
  stepResult: StepResult;
  activeTask: MeasuringTask;
  refForActive?: ReferenceEntry;
  resultCandidate: MeasuringSubmittedCandidate | null;
  activeViewportId?: string;
  resultScreenshots?: {
    yourSolutionUrl?: string;
    referenceSolutionUrl?: string;
  };
  isShowingReferencePreview?: boolean;
  isReferencePreviewAnimating?: boolean;
  onApplyReference?: () => void;
  onExportPdf?: () => void;
}) {
  const valueTolerance =
    typeof refForActive?.acceptedTolerance === "number"
      ? refForActive.acceptedTolerance
      : activeTask.tolerance;
  const locationToleranceMm =
    typeof refForActive?.acceptedLocationToleranceMm === "number"
      ? refForActive.acceptedLocationToleranceMm
      : activeTask.locationToleranceMm;

  const measuredValue = resultCandidate ? resultCandidate.value : undefined;
  const referenceValue = refForActive ? refForActive.value : undefined;
  const valueDiff =
    typeof measuredValue === "number" && typeof referenceValue === "number"
      ? Math.abs(measuredValue - referenceValue)
      : undefined;

  const valueOk =
    typeof measuredValue === "number" && typeof referenceValue === "number"
      ? Math.abs(measuredValue - referenceValue) <= valueTolerance
      : null;

  const hasLocationCheck = !!(
    locationToleranceMm &&
    refForActive?.pointsWorld &&
    resultCandidate?.pointsWorld
  );
  const locationOk =
    hasLocationCheck &&
    !!(
      locationToleranceMm &&
      refForActive?.pointsWorld &&
      resultCandidate?.pointsWorld &&
      pointsMatchWithinTolerance(resultCandidate.pointsWorld, refForActive.pointsWorld, locationToleranceMm)
    );

  const toPlaneMap = (planes?: { viewportId: string; origin: number[] | null; normal: number[] | null }[]) => {
    const map = new Map<string, { origin: number[] | null; normal: number[] | null }>();
    (planes ?? []).forEach((p) => map.set(p.viewportId, { origin: p.origin, normal: p.normal }));
    return map;
  };

  const mprViewportIds = ["CT_AXIAL", "CT_SAGITTAL", "CT_CORONAL"];
  const refMpr = toPlaneMap(refForActive?.mprPlanes);
  const candMpr = toPlaneMap(resultCandidate?.mprPlanes);

  const mprOriginTolMm = 1;
  const mprNormalTolDeg = 1;

  const scoreParts: number[] = [];
  if (typeof valueDiff === "number") {
    scoreParts.push(Math.max(0, 100 - (valueDiff / Math.max(valueTolerance, 0.001)) * 100));
  }
  if (hasLocationCheck && locationToleranceMm && refForActive?.pointsWorld && resultCandidate?.pointsWorld) {
    const direct = resultCandidate.pointsWorld.reduce((sum, point, index) => {
      const refPoint = refForActive.pointsWorld?.[index];
      if (!refPoint) return sum;
      const dx = point[0] - refPoint[0];
      const dy = point[1] - refPoint[1];
      const dz = point[2] - refPoint[2];
      return sum + Math.sqrt(dx * dx + dy * dy + dz * dz);
    }, 0);
    const avg = direct / Math.max(resultCandidate.pointsWorld.length, 1);
    scoreParts.push(Math.max(0, 100 - (avg / Math.max(locationToleranceMm, 0.001)) * 100));
  }
  const overallScore = scoreParts.length ? scoreParts.reduce((sum, value) => sum + value, 0) / scoreParts.length : null;

  const valueSectionTitle = "Measured value";

  return (
    <>
      {refForActive ? null : (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
          Missing reference measurement.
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
          <div className="text-xs uppercase tracking-wide text-zinc-400">Estimated score</div>
          <div className="mt-1 text-2xl font-semibold text-zinc-50">
            {overallScore !== null ? `${overallScore.toFixed(1)}%` : "n/a"}
          </div>
          <div className="mt-1 text-xs text-zinc-400">
            Combines measured value accuracy with placement quality when location tolerance is enabled.
          </div>
        </div>

        <div className="grid gap-2 rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-zinc-200">
          <div className="text-sm font-semibold text-zinc-100">{valueSectionTitle}</div>
          <div className={valueOk === null ? "text-zinc-300" : valueOk ? "text-emerald-200" : "text-red-200"}>
            <span className="text-zinc-400">Measured value:</span>{" "}
            {typeof measuredValue === "number" ? `${measuredValue.toFixed(2)} ${activeTask.unit}` : "n/a"}
          </div>
          <div className="text-zinc-200">
            <span className="text-zinc-400">Reference value:</span>{" "}
            {typeof referenceValue === "number" ? `${referenceValue.toFixed(2)} ${activeTask.unit}` : "n/a"}
          </div>
          <div className={valueOk === null ? "text-zinc-300" : valueOk ? "text-emerald-200" : "text-red-200"}>
            <span className="text-zinc-400">Difference:</span>{" "}
            {typeof valueDiff === "number" ? `${valueDiff.toFixed(2)} ${activeTask.unit}` : "n/a"}
            <span className="text-zinc-500"> (tol {valueTolerance} {activeTask.unit})</span>
          </div>
        </div>

        <div className="grid gap-2 rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-zinc-200">
          <div className="text-sm font-semibold text-zinc-100">Measurement points</div>
          <div>
            <span className="text-zinc-400">Measurement:</span>{" "}
            {formatPoints(resultCandidate?.pointsWorld)}
          </div>
          <div>
            <span className="text-zinc-400">Reference:</span>{" "}
            {formatPoints(refForActive?.pointsWorld)}
          </div>
          {hasLocationCheck ? (
            <div className={locationOk ? "text-emerald-200" : "text-red-200"}>
              <span className="text-zinc-400">Point diff:</span> {locationOk ? "OK" : "FAIL"}
              <span className="text-zinc-500"> (tol +/-{locationToleranceMm} mm)</span>
            </div>
          ) : null}
        </div>

        <div className="grid gap-2 rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-zinc-200">
          <div className="text-sm font-semibold text-zinc-100">MPR planes</div>
          {mprViewportIds.map((vpId) => {
            const refPlane = refMpr.get(vpId);
            const candPlane = candMpr.get(vpId);
            const originDiff = originDiffMm(refPlane?.origin ?? null, candPlane?.origin ?? null);
            const normalDiff = normalDiffDeg(refPlane?.normal ?? null, candPlane?.normal ?? null);
            const originOk = originDiff !== null ? originDiff <= mprOriginTolMm : null;
            const normalOk = normalDiff !== null ? normalDiff <= mprNormalTolDeg : null;
            const highlight = activeViewportId === vpId || resultCandidate?.viewportId === vpId;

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
          <div className="text-sm font-semibold text-zinc-100">Visual comparison</div>
          {isReferencePreviewAnimating ? (
            <div className="rounded-md border border-amber-400/20 bg-amber-500/10 p-2 text-xs text-amber-100">
              An animated transition between your solution and the reference is in progress.
            </div>
          ) : null}
          {isShowingReferencePreview ? (
            <div className="rounded-md border border-sky-400/20 bg-sky-500/10 p-2 text-xs text-sky-100">
              The viewer is currently showing the reference setup. Use the action below to restore your original solution.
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
