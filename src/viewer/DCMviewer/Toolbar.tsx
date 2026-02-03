import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { activateTool, isToolActive } from "./ToolService";
import { utilities } from "@cornerstonejs/tools";
import {
  FaAdjust,
  FaArrowsAltV,
  FaHandPaper,
  FaSearchPlus,
  FaPalette,
  FaCheck,
  FaPlay,
  FaPause,
} from "react-icons/fa";

type ToolButton = {
  key: string;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
};

export type PresetKey = "default" | "bones" | "muscles" | "lung";

export function Toolbar({
  toolGroupId,
  preset,
  onChangePreset,
  presetEnabled = true,
  getActiveViewportElement,
  cineEnabled,
}: {
  toolGroupId: string;
  preset: PresetKey;
  onChangePreset: (p: PresetKey) => void;

  presetEnabled?: boolean;

  getActiveViewportElement?: () => HTMLDivElement | null;
  cineEnabled?: boolean;
}) {
  const btnBase =
    "inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-100 hover:bg-white/[0.08] active:bg-white/[0.10] transition";

  const btnActive =
    btnBase +
    " bg-white/[0.10] ring-2 ring-emerald-400/40 border-emerald-300/30 shadow-md shadow-black/40";

  const tools = useMemo<ToolButton[]>(
    () => [
      { key: "Pan", label: "Pan", Icon: FaHandPaper },
      { key: "Zoom", label: "Zoom", Icon: FaSearchPlus },
      { key: "WindowLevel", label: "Contrast", Icon: FaAdjust },
      { key: "StackScroll", label: "Scroll", Icon: FaArrowsAltV },
    ],
    []
  );

  const presets = useMemo(
    () =>
      [
        { key: "default" as const, label: "Default" },
        { key: "bones" as const, label: "Bones" },
        { key: "muscles" as const, label: "Muscles" },
        { key: "lung" as const, label: "Lung" },
      ] as const,
    []
  );

  const [openPreset, setOpenPreset] = useState(false);
  const presetRef = useRef<HTMLDivElement>(null);
  const presetBtnRef = useRef<HTMLButtonElement>(null);
  const presetMenuRef = useRef<HTMLDivElement>(null);
  const [presetMenuPos, setPresetMenuPos] = useState<{ top: number; left: number } | null>(
    null
  );

  useEffect(() => {
    if (!presetEnabled) setOpenPreset(false);
  }, [presetEnabled]);

  // cine state
  const [cineOn, setCineOn] = useState(false);
  const [fps, setFps] = useState(24);

  useEffect(() => {
    if (!openPreset) return;

    const onDocDown = (ev: MouseEvent) => {
      const el = presetRef.current;
      if (!el) return;
      if (ev.target instanceof Node && el.contains(ev.target)) return;
      setOpenPreset(false);
    };

    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, [openPreset]);

  // Drz preset menu v ramci obrazovky.
  // Prefer otvorit doprava, ak sa nezmesti, otvor dolava.
  // Top clampni, aby menu nevyliezlo mimo viewport.
  useLayoutEffect(() => {
    if (!openPreset) return;

    const calc = () => {
      const btn = presetBtnRef.current;
      const menu = presetMenuRef.current;
      if (!btn || !menu) return;

      const br = btn.getBoundingClientRect();
      const mr = menu.getBoundingClientRect();

      const pad = 8;
      const gap = 8;

      let left = br.right + gap;
      if (left + mr.width > window.innerWidth - pad) {
        left = br.left - mr.width - gap;
      }
      left = Math.max(pad, Math.min(left, window.innerWidth - mr.width - pad));

      let top = br.top;
      if (top + mr.height > window.innerHeight - pad) {
        top = window.innerHeight - mr.height - pad;
      }
      top = Math.max(pad, Math.min(top, window.innerHeight - mr.height - pad));

      setPresetMenuPos({ top, left });
    };

    requestAnimationFrame(calc);

    window.addEventListener("resize", calc);
    window.addEventListener("scroll", calc, true);
    return () => {
      window.removeEventListener("resize", calc);
      window.removeEventListener("scroll", calc, true);
    };
  }, [openPreset]);

  useEffect(() => {
    if (presetEnabled) return;
    if (openPreset) setOpenPreset(false);
  }, [presetEnabled, openPreset]);

  useEffect(() => {
    return () => {
      const el = getActiveViewportElement?.();
      if (el) {
        try {
          utilities.cine.stopClip(el);
        } catch {
        }
      }
    };
  }, [getActiveViewportElement]);

  const toggleCine = () => {
    if (!cineEnabled) return;

    const el = getActiveViewportElement?.();
    if (!el) return;

    setCineOn((prev) => {
      const next = !prev;
      try {
        if (next) utilities.cine.playClip(el, { framesPerSecond: fps });
        else utilities.cine.stopClip(el);
      } catch {
      }
      return next;
    });
  };

  const applyFps = (v: number) => {
    if (!Number.isFinite(v) || v <= 0) return;
    setFps(v);

    if (!cineEnabled) return;
    if (!cineOn) return;

    const el = getActiveViewportElement?.();
    if (!el) return;

    try {
      utilities.cine.playClip(el, { framesPerSecond: v });
    } catch {
    }
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative" ref={presetRef}>
        <button
          type="button"
          onClick={() => {
            if (!presetEnabled) return;
            setOpenPreset((v) => !v);
          }}
          disabled={!presetEnabled}
          className={openPreset || preset !== "default" ? btnActive : btnBase}
          aria-haspopup="menu"
          aria-expanded={openPreset}
          aria-label="Preset"
          title={
            presetEnabled
              ? "Preset (iba 3D viewport)"
              : "Preset je dostupny iba v layoute s 3D viewportom"
          }
          ref={presetBtnRef}
        >
          <FaPalette className="h-4 w-4" />
        </button>

        {openPreset && presetEnabled && (
          <div
            role="menu"
            ref={presetMenuRef}
            className="fixed z-50 min-w-40 rounded-2xl border border-white/10 bg-[#0b0b0d]/95 shadow-xl shadow-black/60 backdrop-blur p-1 max-h-[calc(100vh-16px)] overflow-auto"
            style={{
              top: presetMenuPos?.top ?? 8,
              left: presetMenuPos?.left ?? 8,
            }}
          >
            {presets.map((p) => {
              const active = p.key === preset;
              return (
                <button
                  key={p.key}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onChangePreset(p.key);
                    setOpenPreset(false);
                  }}
                  className={
                    "w-full px-3 py-2 rounded-xl text-left text-sm flex items-center gap-2 transition " +
                    (active
                      ? "bg-white/[0.10] ring-1 ring-emerald-400/30"
                      : "hover:bg-white/[0.06]")
                  }
                >
                  <span className="w-4 inline-flex justify-center">
                    {active ? <FaCheck className="h-3 w-3" /> : null}
                  </span>
                  <span className={active ? "text-zinc-50" : "text-zinc-200"}>{p.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {tools.map((t) => {
        const active = isToolActive(toolGroupId, t.key);
        const Icon = t.Icon;
        return (
          <button
            key={t.key}
            type="button"
            onClick={() => activateTool(toolGroupId, t.key)}
            className={active ? btnActive : btnBase}
            aria-pressed={active}
            aria-label={t.label}
            title={t.label}
          >
            <Icon className="h-4 w-4" />
          </button>
        );
      })}

      <div className="mt-2 w-full">
        <button
          type="button"
          onClick={toggleCine}
          disabled={!cineEnabled}
          className={
            (cineOn ? btnActive : btnBase) +
            " w-10 h-10 " +
            (!cineEnabled ? " opacity-40 pointer-events-none" : "")
          }
          aria-label="Cine"
          title="Cine"
        >
          {cineOn ? <FaPause className="h-4 w-4" /> : <FaPlay className="h-4 w-4" />}
        </button>

        <div className="mt-2 flex flex-col items-center gap-1 text-xs opacity-80">
          <span>FPS</span>
          <input
            type="number"
            min={1}
            max={100}
            value={fps}
            onChange={(e) => applyFps(Number(e.target.value))}
            className="w-14 rounded-lg border border-white/10 bg-black/20 px-2 py-1 text-xs text-zinc-100 outline-none"
            disabled={!cineEnabled}
          />
        </div>
      </div>
    </div>
  );
}
