import { Link } from "react-router-dom";

const cardShell =
  "relative rounded-2xl border border-zinc-800 bg-zinc-950/60 shadow-lg shadow-black/30 backdrop-blur";
const cardShine =
  "pointer-events-none absolute inset-0 bg-gradient-to-br from-zinc-800/20 via-transparent to-zinc-900/40";

type Tile = {
  title: string;
  badge: string;
  description: string;
  href: string;
};

export default function TestingPage() {
  const tiles: Tile[] = [
    {
      title: "Measuring",
      badge: "Tools",
      description:
        "Prepared space for assignments and measurement testing (length, angle, ROI, and similar tools).",
      href: "/education/testing/measuring",
    },
    {
      title: "Segmentation",
      badge: "Tools",
      description:
        "Prepared space for segmentation testing (brush/eraser, labelmap, comparison).",
      href: "/education/testing/segmentation",
    },
    {
      title: "MPR lines",
      badge: "Test",
      description:
        "Test MPR plane setup (origin + normal) against a saved reference.",
      href: "/education/testing/mpr",
    },
    {
      title: "(TBD)",
      badge: "Soon",
      description:
        "Current placeholder for future tests that may be added later.",
      href: "/education/testing/tbd-2",
    },
  ];

  return (
    <div className={`${cardShell} h-full min-h-0 overflow-hidden`}>
      <div className={cardShine} />
      <div className="relative h-full min-h-0 overflow-auto p-6">
        <div className="flex flex-col gap-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold leading-tight tracking-tight text-zinc-50">
                Education
              </h1>
              <span className="inline-flex items-center rounded-md border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
                Testing
              </span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              A section for tool practice and educational tests. Cards for Measuring,
              Segmentation, and MPR are ready, with one placeholder for future additions.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {tiles.map((t) => (
              <Link
                key={t.href}
                to={t.href}
                className={`${cardShell} overflow-hidden block focus:outline-none focus:ring-2 focus:ring-white/10`}
              >
                <div className={cardShine} />
                <div className="relative p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-zinc-50">{t.title}</div>
                      <p className="mt-1 text-sm text-zinc-400">{t.description}</p>
                    </div>
                    <div className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300">
                      {t.badge}
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
