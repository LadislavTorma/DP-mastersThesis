import type { SegmentationTask } from "./segmentationConfig";
import type { SegmentationReferenceEntry } from "./segmentationStorage";
import type { SegmentationCandidate, StepResult } from "./useSegmentationSession";

const formatPoint = (p?: number[] | null) => {
  if (!p || p.length < 3) return "n/a";
  return `${p[0].toFixed(1)}, ${p[1].toFixed(1)}, ${p[2].toFixed(1)}`;
};

const distanceMm = (a?: number[] | null, b?: number[] | null) => {
  if (!a || !b || a.length < 3 || b.length < 3) return null;
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
};

export default function SegmentationResultPanel({
  helpSectionClass,
  stepResult,
  activeTask,
  refForActive,
  resultCandidate,
  onExportPdf,
}: {
  helpSectionClass: string;
  stepResult: StepResult;
  activeTask: SegmentationTask;
  refForActive?: SegmentationReferenceEntry;
  resultCandidate: SegmentationCandidate | null;
  onExportPdf?: () => void;
}) {
  const volumeTolerancePct =
    typeof refForActive?.acceptedVolumeTolerancePct === "number"
      ? refForActive.acceptedVolumeTolerancePct
      : activeTask.volumeTolerancePct;
  const centroidToleranceMm =
    typeof refForActive?.acceptedCentroidToleranceMm === "number"
      ? refForActive.acceptedCentroidToleranceMm
      : activeTask.centroidToleranceMm;

  const refCount = refForActive?.voxelCount;
  const candCount = resultCandidate?.voxelCount;

  const diffPct =
    typeof refCount === "number" && typeof candCount === "number" && refCount > 0
      ? (Math.abs(refCount - candCount) / refCount) * 100
      : null;

  const volumeOk = diffPct !== null ? diffPct <= volumeTolerancePct : null;

  const centroidDiff = distanceMm(refForActive?.centroidMm, resultCandidate?.centroidMm);
  const centroidOk = centroidDiff !== null ? centroidDiff <= centroidToleranceMm : null;

  return (
    <>
      {refForActive ? null : (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
          Reference segmentation is missing.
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
          <div className="text-sm font-semibold text-zinc-100">Volume</div>
          <div className={volumeOk === null ? "text-zinc-300" : volumeOk ? "text-emerald-200" : "text-red-200"}>
            <span className="text-zinc-400">Voxels:</span> {typeof candCount === "number" ? candCount : "n/a"}
          </div>
          <div className="text-zinc-200">
            <span className="text-zinc-400">Reference:</span> {typeof refCount === "number" ? refCount : "n/a"}
          </div>
          <div className={volumeOk === null ? "text-zinc-300" : volumeOk ? "text-emerald-200" : "text-red-200"}>
            <span className="text-zinc-400">Difference:</span> {diffPct !== null ? `${diffPct.toFixed(1)}%` : "n/a"}
            <span className="text-zinc-500"> (tol {volumeTolerancePct}%)</span>
          </div>
        </div>

        <div className="grid gap-2 rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-zinc-200">
          <div className="text-sm font-semibold text-zinc-100">Centroid</div>
          <div>
            <span className="text-zinc-400">Segmentation:</span> {formatPoint(resultCandidate?.centroidMm)}
          </div>
          <div>
            <span className="text-zinc-400">Reference:</span> {formatPoint(refForActive?.centroidMm)}
          </div>
          <div className={centroidOk === null ? "text-zinc-300" : centroidOk ? "text-emerald-200" : "text-red-200"}>
            <span className="text-zinc-400">Diff:</span> {centroidDiff !== null ? `${centroidDiff.toFixed(1)} mm` : "n/a"}
            <span className="text-zinc-500"> (tol {centroidToleranceMm} mm)</span>
          </div>
        </div>

        {onExportPdf ? (
          <button
            type="button"
            onClick={onExportPdf}
            className="mt-2 w-full rounded-lg border border-white/10 bg-white/10 px-3 py-2 text-sm text-zinc-100 hover:bg-white/20"
          >
            Export results (PDF)
          </button>
        ) : null}
      </div>
    </>
  );
}
