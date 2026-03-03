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
        <div className="font-semibold text-zinc-100">Zadanie</div>
        <div className="text-sm font-mono text-zinc-200 leading-relaxed tracking-tight">
          {activeTask.hint}
        </div>
      </div>

      <div className={helpSectionClass + " grid gap-2"}>
        <div className="font-semibold text-zinc-100">Odporúčanie</div>
        {refForActive?.viewportId ? (
          <div className="text-sm font-mono text-zinc-200 tracking-tight">
            <span className="font-semibold text-zinc-100">Viewport:</span> {refForActive.viewportId}
          </div>
        ) : (
          <div className="text-sm font-mono text-zinc-200 tracking-tight">
            <span className="font-semibold text-zinc-100">Rovina:</span> {activeTask.requiredOrientation}
          </div>
        )}
        <div className="text-sm font-mono text-zinc-200 tracking-tight">
          <span className="font-semibold text-zinc-100">Tool:</span> {activeTask.toolKey}
        </div>
      </div>

      <div className={helpSectionClass + " grid gap-2"}>
        <div className="font-semibold text-zinc-100">Hodnotenie</div>
        <div className="text-sm font-mono text-zinc-200 leading-relaxed tracking-tight">
          <span className="font-semibold text-zinc-100">Hodnota:</span> porovnáva sa s referenciou
          <span className="text-zinc-300"> (tolerancia {valueTolerance} {activeTask.unit})</span>.
        </div>
        {locationToleranceMm ? (
          <div className="text-sm font-mono text-zinc-200 leading-relaxed tracking-tight">
            <span className="font-semibold text-zinc-100">Poloha:</span> kontroluje sa, či je meranie na správnom mieste
            <span className="text-zinc-300"> (±{locationToleranceMm} mm)</span>.
          </div>
        ) : null}
        <div className="text-sm font-mono text-zinc-200 leading-relaxed tracking-tight">
          <span className="font-semibold text-zinc-100">MPR:</span> kontroluje sa správne nastavenie roviny merania podľa viewportu/orientácie.Hodnotené je, iba nastavenie roviny v ktorej prebieha meranie, nie samotné nastavenie MPR viewports. Preto ak je požadovaná rovina AXIAL, stačí, že meranie prebehne v AXIAL rovine, aj keď sú zapnuté všetky 3 MPR viewports.
        </div>
      </div>
    </>
  );
}
