import type { MprTask } from "./mprConfig";
import type { MprReferenceEntry } from "./mprStorage";

const viewportLabel = (viewportId?: string) => {
  if (!viewportId) return "any plane";
  const id = viewportId.toLowerCase();
  if (id.includes("axial")) return "AXIAL";
  if (id.includes("sagittal")) return "SAGITTAL";
  if (id.includes("coronal")) return "CORONAL";
  return viewportId;
};

export default function MprHintPanel({
  helpSectionClass,
  activeTask,
  refForActive,
}: {
  helpSectionClass: string;
  activeTask: MprTask;
  refForActive?: MprReferenceEntry;
}) {
  const originTolerance =
    typeof refForActive?.mprOriginToleranceMm === "number"
      ? refForActive.mprOriginToleranceMm
      : activeTask.mprOriginToleranceMm;

  const normalTolerance =
    typeof refForActive?.mprNormalToleranceDeg === "number"
      ? refForActive.mprNormalToleranceDeg
      : activeTask.mprNormalToleranceDeg;

  const hasReference = !!refForActive?.mprPlanes?.length;
  const primaryPlane = viewportLabel(refForActive?.viewportId);

  return (
    <>
      <div className={helpSectionClass + " grid gap-2"}>
        <div className="font-semibold text-zinc-100">Assignment</div>
        <div className="text-sm text-zinc-200 leading-relaxed">
          Adjust the MPR lines so all three planes intersect at the same anatomical point.
        </div>
        <div className="text-sm text-zinc-300 leading-relaxed">
          The goal is not segmentation, but correct plane intersection and orientation.
        </div>
      </div>

      <div className={helpSectionClass + " grid gap-2"}>
        <div className="font-semibold text-zinc-100">Reference target</div>
        {hasReference ? (
          <div className="text-sm text-zinc-200">
            <span className="font-semibold text-zinc-100">Start in plane:</span> {primaryPlane}
          </div>
        ) : (
          <div className="text-sm text-zinc-200">
            No reference has been saved yet, so keep the planes anatomically consistent.
          </div>
        )}
        <div className="text-sm text-zinc-200">
          1) Align the intersection in the first plane with the target point.
        </div>
        <div className="text-sm text-zinc-200">
          2) In SAGITTAL and CORONAL, fine-tune the intersection to the same point.
        </div>
        <div className="text-sm text-zinc-200">
          3) Check that the lines are not flipped and the direction is consistent in every plane.
        </div>
      </div>

      <div className={helpSectionClass + " grid gap-2"}>
        <div className="font-semibold text-zinc-100">How to tell it is correct</div>
        <div className="text-sm text-zinc-200 leading-relaxed">
          The evaluation checks how closely the MPR plane (origin + normal) matches the reference.
        </div>
        <div className="text-sm text-zinc-200">
          Origin tolerance: +/-{originTolerance} mm, normal tolerance: +/-{normalTolerance} deg.
        </div>
        {!hasReference ? (
          <div className="text-sm text-zinc-400">
            Without a reference, the student cannot get a valid result. Save a reference in author mode first.
          </div>
        ) : (
          <div className="text-sm text-zinc-300">
            If the result is FAIL, first refine the intersection, then fine-tune the line orientation.
          </div>
        )}
      </div>
    </>
  );
}
