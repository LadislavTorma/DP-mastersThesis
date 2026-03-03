import type { MprTask } from "./mprConfig";
import type { MprReferenceEntry } from "./mprStorage";

const viewportLabel = (viewportId?: string) => {
  if (!viewportId) return "ľubovoľná rovina";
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
        <div className="font-semibold text-zinc-100">Zadanie</div>
        <div className="text-sm text-zinc-200 leading-relaxed">
          Nastav MPR línie tak, aby sa všetky tri roviny pretínali v rovnakom anatomickom bode.
        </div>
        <div className="text-sm text-zinc-300 leading-relaxed">
          Cieľom nie je segmentácia, ale správne nastavenie priesečníka a orientácie rovín.
        </div>
      </div>

      <div className={helpSectionClass + " grid gap-2"}>
        <div className="font-semibold text-zinc-100">Cieľ podľa referencie</div>
        {hasReference ? (
          <div className="text-sm text-zinc-200">
            <span className="font-semibold text-zinc-100">Začni v rovine:</span> {primaryPlane}
          </div>
        ) : (
          <div className="text-sm text-zinc-200">
            Referencia zatiaľ nie je uložená, nastav roviny anatomicky konzistentne.
          </div>
        )}
        <div className="text-sm text-zinc-200">
          1) Zarovnaj priesečník v prvej rovine na cieľový bod.
        </div>
        <div className="text-sm text-zinc-200">
          2) V SAGITTAL a CORONAL dolaď priesečník na rovnaký bod.
        </div>
        <div className="text-sm text-zinc-200">
          3) Skontroluj, že línie nie sú preklopené a smer sedí vo všetkých rovinách.
        </div>
      </div>

      <div className={helpSectionClass + " grid gap-2"}>
        <div className="font-semibold text-zinc-100">Ako vieš, že je to správne</div>
        <div className="text-sm text-zinc-200 leading-relaxed">
          Hodnotí sa zhoda MPR roviny (origin + normal) s referenciou.
        </div>
        <div className="text-sm text-zinc-200">
          Tolerancia origin: ±{originTolerance} mm, normal: ±{normalTolerance}°.
        </div>
        {!hasReference ? (
          <div className="text-sm text-zinc-400">
            Bez referencie študent nevie dostať korektné hodnotenie. Najprv ulož referenciu v author režime.
          </div>
        ) : (
          <div className="text-sm text-zinc-300">
            Pri FAIL najprv dolaď priesečník, potom jemne dorovnaj orientáciu línie.
          </div>
        )}
      </div>
    </>
  );
}
