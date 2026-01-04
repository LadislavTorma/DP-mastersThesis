import logo from "./assets/logo.png";

const cardShell =
  "relative rounded-2xl border border-zinc-800 bg-zinc-950/60 shadow-lg shadow-black/30 backdrop-blur";
const cardShine =
  "pointer-events-none absolute inset-0 bg-gradient-to-br from-zinc-800/20 via-transparent to-zinc-900/40";

export default function AboutPage() {
  return (
    <div className={`${cardShell} h-full min-h-0 overflow-hidden`}>
      <div className={cardShine} />
      <div className="relative h-full min-h-0 overflow-auto p-6">
        <div className="flex flex-col gap-6">
          {/* Header */}
          <div className="flex items-start gap-4">
            <div className={`${cardShell} h-14 w-14 shrink-0`}>
              <div className={cardShine} />
              <div className="relative flex h-full w-full items-center justify-center">
                <img src={logo} alt="MedEDU logo" className="h-8 w-8 opacity-90" />
              </div>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold leading-tight tracking-tight text-zinc-50">
                  MedEDU
                </h1>

                <span className="inline-flex items-center rounded-md border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
                  DICOM Learning
                </span>

                <span className="inline-flex items-center rounded-md border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
                  Viewer + Education
                </span>
              </div>

              <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                Edukačná webová aplikácia pre prácu s medicínskymi obrazmi. Zameraná na základné
                koncepty interpretácie. Navigácia je rozdelená na Viewer a Education.
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                <span className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200">
                  import DICOM
                </span>
                <span className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200">
                  zoom, pan, windowing
                </span>
                <span className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200">
                  edukácia krok po kroku
                </span>
              </div>
            </div>
          </div>

          {/* Two small cards */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className={`${cardShell} overflow-hidden`}>
              <div className={cardShine} />
              <div className="relative p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-zinc-50">Čo tu nájdeš</div>
                    <p className="mt-1 text-sm text-zinc-400">Rýchly prehľad funkcií aplikácie.</p>
                  </div>
                  <div className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300">
                    Obsah
                  </div>
                </div>

                <ul className="mt-4 space-y-2 text-sm text-zinc-300">
                  <li className="flex gap-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-500" />
                    <span>DICOM Viewer (Stack, MPR 2×2, 3D + MPR)</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-500" />
                    <span>Výber série a základné ovládanie zobrazenia</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-500" />
                    <span>Vzdelávacie sekcie (Learning, Testing)</span>
                  </li>
                </ul>
              </div>
            </div>

            <div className={`${cardShell} overflow-hidden`}>
              <div className={cardShine} />
              <div className="relative p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-zinc-50">Poznámka</div>
                    <p className="mt-1 text-sm text-zinc-400">Bezpečné použitie a kontext.</p>
                  </div>
                  <div className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300">
                    Info
                  </div>
                </div>

                <p className="mt-4 text-sm leading-relaxed text-zinc-300">
                  Aplikácia je určená na edukačné účely. Nenahrádza klinické vyhodnotenie ani
                  certifikované medicínske nástroje.
                </p>
              </div>
            </div>
          </div>

          {/* Technologies card */}
          <div className={`${cardShell} overflow-hidden`}>
            <div className={cardShine} />
            <div className="relative p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-zinc-50">Technológie</div>
                  <p className="mt-1 text-sm text-zinc-400">Prehľad stacku, na ktorom je appka postavená.</p>
                </div>

                <div className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300">
                  Stack
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <span className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200">
                  React
                </span>
                <span className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200">
                  TypeScript
                </span>
                <span className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200">
                  Vite
                </span>
                <span className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200">
                  Tailwind CSS
                </span>
                <span className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200">
                  CornerstoneJS
                </span>
              </div>

              <div className="mt-4 space-y-2 text-sm text-zinc-300">
                <div className="flex gap-2">
                  <span className="mt-0.5 h-1.5 w-1.5 rounded-full bg-zinc-500" />
                  <p>
                    <span className="font-medium text-zinc-100">Frontend:</span> React + TypeScript + Vite pre rýchly vývoj a stabilný build.
                  </p>
                </div>

                <div className="flex gap-2">
                  <span className="mt-0.5 h-1.5 w-1.5 rounded-full bg-zinc-500" />
                  <p>
                    <span className="font-medium text-zinc-100">UI:</span> Tailwind CSS pre jednotný dizajn a opakovateľné komponenty.
                  </p>
                </div>

                <div className="flex gap-2">
                  <span className="mt-0.5 h-1.5 w-1.5 rounded-full bg-zinc-500" />
                  <p>
                    <span className="font-medium text-zinc-100">DICOM rendering:</span> CornerstoneJS na obraz, zoom, pan, a windowing.
                  </p>
                </div>
              </div>

              <div className="mt-4 rounded-md border border-zinc-800 bg-zinc-950/50 p-3">
                <div className="text-xs font-semibold text-zinc-200">Mini tip (prakticky)</div>
                <p className="mt-1 text-xs text-zinc-400">
                  Keď UI vyzerá jak čisté HTML, Tailwind ti nebeží. Skús test s elementom s className{" "}
                  <span className="font-mono text-zinc-300">bg-red-500</span>.
                </p>
              </div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
