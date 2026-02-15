import type { MprTask } from "./mprConfig";
import type { MprReferenceEntry } from "./mprStorage";

export default function MprHintPanel({
  helpSectionClass,
  activeTask,
  refForActive,
}: {
  helpSectionClass: string;
  activeTask: MprTask;
  refForActive?: MprReferenceEntry;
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
        {refForActive?.viewportId ? (
          <div className="text-sm text-zinc-200">
            <span className="font-semibold text-zinc-100">Viewport:</span> {refForActive.viewportId}
          </div>
        ) : (
          <div className="text-sm text-zinc-200">
            <span className="font-semibold text-zinc-100">Rovina:</span> {activeTask.requiredOrientation}
          </div>
        )}
        <div className="text-sm text-zinc-200">
          <span className="font-semibold text-zinc-100">MPR lines:</span> uprav rotaciu a posun roviny.
        </div>
      </div>

      <div className={helpSectionClass + " grid gap-2"}>
        <div className="font-semibold text-zinc-100">Hodnotenie</div>
        <div className="text-sm text-zinc-200 leading-relaxed">
          Kontroluje sa zhoda MPR roviny (origin + normal) s referenciou.
        </div>
        <div className="text-sm text-zinc-200">
          Tolerancia origin: ±{activeTask.mprOriginToleranceMm} mm, normal: ±{activeTask.mprNormalToleranceDeg}°.
        </div>
      </div>
    </>
  );
}
