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
        <div className="font-semibold text-zinc-100">Zadanie</div>
        <div className="text-sm text-zinc-200 leading-relaxed">
          Segmentuj rovnakú anatomickú štruktúru, ktorá bola použitá v referencii.
        </div>
        <div className="text-sm text-zinc-300 leading-relaxed">
          Začni v reze, kde je štruktúra najlepšie viditeľná, a postupne ju uzavri aj v susedných rezoch.
        </div>
      </div>

      <div className={helpSectionClass + " grid gap-2"}>
        <div className="font-semibold text-zinc-100">Odporucanie</div>
        <div className="text-sm text-zinc-200">
          <span className="font-semibold text-zinc-100">Tool:</span> {activeTask.requiredToolKey}
        </div>
        {refForActive ? (
          <>
            <div className="text-sm text-zinc-200">
              <span className="font-semibold text-zinc-100">Referencia:</span> ulozena
            </div>
            <div className="text-sm text-zinc-300">
              Cieľový objem je približne {refForActive.voxelCount} voxelov.
            </div>
          </>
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
          Tolerancia objemu: ±{volumeTolerancePct}%
        </div>
        <div className="text-sm text-zinc-200">
          Tolerancia centroidu: ±{centroidToleranceMm} mm
        </div>
      </div>
    </>
  );
}
