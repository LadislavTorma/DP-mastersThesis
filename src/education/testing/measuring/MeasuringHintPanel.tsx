import type { ReferenceEntry } from "../../measuringTest/measuringTestStorage";
import type { MeasuringTask } from "./measuringConfig";

export default function MeasuringHintPanel({
  helpSectionClass,
  activeTask,
  refForActive,
}: {
  helpSectionClass: string;
  activeTask: MeasuringTask;
  refForActive?: ReferenceEntry;
}) {
  const valueTolerance =
    typeof refForActive?.acceptedTolerance === "number"
      ? refForActive.acceptedTolerance
      : activeTask.tolerance;
  const locationToleranceMm =
    typeof refForActive?.acceptedLocationToleranceMm === "number"
      ? refForActive.acceptedLocationToleranceMm
      : activeTask.locationToleranceMm;

  return (
    <>
      <div className={helpSectionClass + " grid gap-2"}>
        <div className="font-semibold text-zinc-100">Assignment</div>
        <div className="text-sm font-mono text-zinc-200 leading-relaxed tracking-tight">
          {activeTask.hint}
        </div>
      </div>

      <div className={helpSectionClass + " grid gap-2"}>
        <div className="font-semibold text-zinc-100">Recommendation</div>
        {refForActive?.viewportId ? (
          <div className="text-sm font-mono text-zinc-200 tracking-tight">
            <span className="font-semibold text-zinc-100">Viewport:</span> {refForActive.viewportId}
          </div>
        ) : (
          <div className="text-sm font-mono text-zinc-200 tracking-tight">
            <span className="font-semibold text-zinc-100">Plane:</span> {activeTask.requiredOrientation}
          </div>
        )}
        <div className="text-sm font-mono text-zinc-200 tracking-tight">
          <span className="font-semibold text-zinc-100">Tool:</span> {activeTask.toolKey}
        </div>
      </div>

      <div className={helpSectionClass + " grid gap-2"}>
        <div className="font-semibold text-zinc-100">Evaluation</div>
        <div className="text-sm font-mono text-zinc-200 leading-relaxed tracking-tight">
          <span className="font-semibold text-zinc-100">Value:</span> compared against the reference
          <span className="text-zinc-300"> (tolerance {valueTolerance} {activeTask.unit})</span>.
        </div>
        {locationToleranceMm ? (
          <div className="text-sm font-mono text-zinc-200 leading-relaxed tracking-tight">
            <span className="font-semibold text-zinc-100">Location:</span> checks whether the measurement is placed correctly
            <span className="text-zinc-300"> (+/-{locationToleranceMm} mm)</span>.
          </div>
        ) : null}
        <div className="text-sm font-mono text-zinc-200 leading-relaxed tracking-tight">
          <span className="font-semibold text-zinc-100">MPR:</span> the measurement plane is checked against the viewport or orientation requirement. Only the plane where the measurement is performed is evaluated, not the full MPR viewport setup. If AXIAL is required, it is enough for the measurement to be made in the AXIAL plane even if all 3 MPR viewports are enabled.
        </div>
      </div>
    </>
  );
}
