import type { SegmentationTask } from "./segmentationConfig";
import type { SegmentationReferenceEntry } from "./segmentationStorage";

export default function SegmentationHintPanel({
  helpSectionClass,
  activeTask,
  refForActive,
}: {
  helpSectionClass: string;
  activeTask: SegmentationTask;
  refForActive?: SegmentationReferenceEntry;
}) {
  const volumeTolerancePct =
    typeof refForActive?.acceptedVolumeTolerancePct === "number"
      ? refForActive.acceptedVolumeTolerancePct
      : activeTask.volumeTolerancePct;
  const centroidToleranceMm =
    typeof refForActive?.acceptedCentroidToleranceMm === "number"
      ? refForActive.acceptedCentroidToleranceMm
      : activeTask.centroidToleranceMm;

  return (
    <>
      <div className={helpSectionClass + " grid gap-2"}>
        <div className="font-semibold text-zinc-100">Assignment</div>
        <div className="text-sm text-zinc-200 leading-relaxed">
          Segment the same anatomical structure that was used in the reference.
        </div>
        <div className="text-sm text-zinc-300 leading-relaxed">
          Start in the slice where the structure is most visible, then close it gradually in neighboring slices.
        </div>
      </div>

      <div className={helpSectionClass + " grid gap-2"}>
        <div className="font-semibold text-zinc-100">Recommendation</div>
        <div className="text-sm text-zinc-200">
          <span className="font-semibold text-zinc-100">Tool:</span> {activeTask.requiredToolKey}
        </div>
        {refForActive ? (
          <>
            <div className="text-sm text-zinc-200">
              <span className="font-semibold text-zinc-100">Reference:</span> saved
            </div>
            <div className="text-sm text-zinc-300">
              Target volume is approximately {refForActive.voxelCount} voxels.
            </div>
          </>
        ) : (
          <div className="text-sm text-zinc-200">
            <span className="font-semibold text-zinc-100">Reference:</span> missing
          </div>
        )}
      </div>

      <div className={helpSectionClass + " grid gap-2"}>
        <div className="font-semibold text-zinc-100">Evaluation</div>
        <div className="text-sm text-zinc-200 leading-relaxed">
          Voxel count and segmentation centroid position are compared.
        </div>
        <div className="text-sm text-zinc-200">Volume tolerance: ±{volumeTolerancePct}%</div>
        <div className="text-sm text-zinc-200">Centroid tolerance: ±{centroidToleranceMm} mm</div>
      </div>
    </>
  );
}
