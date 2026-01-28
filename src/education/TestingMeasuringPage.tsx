const cardShell =
  "relative rounded-2xl border border-zinc-800 bg-zinc-950/60 shadow-lg shadow-black/30 backdrop-blur";
const cardShine =
  "pointer-events-none absolute inset-0 bg-gradient-to-br from-zinc-800/20 via-transparent to-zinc-900/40";

export default function TestingMeasuringPage() {
  return (
    <div className={`${cardShell} h-full min-h-0 overflow-hidden`}>
      <div className={cardShine} />
      <div className="relative h-full min-h-0 overflow-auto p-6">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold leading-tight tracking-tight text-zinc-50">
              Measuring
            </h1>
            <span className="inline-flex items-center rounded-md border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
              Education / Testing
            </span>
          </div>

          <p className="text-sm leading-relaxed text-zinc-400">
            Sem pôjde obsah pre testovanie meracích nástrojov (length, angle, ROI…).
          </p>

          <div className={`${cardShell} overflow-hidden`}>
            <div className={cardShine} />
            <div className="relative p-5">
              <div className="text-sm font-semibold text-zinc-50">Pripravené</div>
              <p className="mt-1 text-sm text-zinc-400">
                Zatiaľ placeholder – doplníme konkrétne úlohy a postup.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
