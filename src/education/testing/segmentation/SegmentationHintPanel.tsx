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
  return (
    <>
      <div className={helpSectionClass + " grid gap-2"}>
        <div className="font-semibold text-zinc-100">Zadanie</div>
        <div className="text-sm text-zinc-200 leading-relaxed">
          {activeTask.hint}
        </div>
      </div>

      <div className={helpSectionClass + " grid gap-2"}>
        <div className="font-semibold text-zinc-100">Odporucanie</div>
        <div className="text-sm text-zinc-200">
          <span className="font-semibold text-zinc-100">Tool:</span> {activeTask.requiredToolKey}
        </div>
        {refForActive ? (
          <div className="text-sm text-zinc-200">
            <span className="font-semibold text-zinc-100">Referencia:</span> ulozena
          </div>
        ) : (
          <div className="text-sm text-zinc-200">
            <span className="font-semibold text-zinc-100">Referencia:</span> chyba
          </div>
        )}
      </div>

      <div className={helpSectionClass + " grid gap-2"}>
        <div className="font-semibold text-zinc-100">Hodnotenie</div>
        <div className="text-sm text-zinc-200 leading-relaxed">
          Porovnava sa pocet voxelov a poloha centroidu segmentacie.
        </div>
        <div className="text-sm text-zinc-200">
          Tolerancia objemu: ±{activeTask.volumeTolerancePct}%
        </div>
        <div className="text-sm text-zinc-200">
          Tolerancia centroidu: ±{activeTask.centroidToleranceMm} mm
        </div>
      </div>
    </>
  );
}
