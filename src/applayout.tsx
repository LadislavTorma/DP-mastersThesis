import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import clsx from "clsx";
import Sidebar from "./Sidebar";

export default function AppLayout() {
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Cornerstone refresh when layout changes
  useEffect(() => {
    const t = window.setTimeout(() => window.dispatchEvent(new Event("resize")), 80);
    return () => window.clearTimeout(t);
  }, [open]);

  return (
    <div className="h-screen w-full bg-zinc-950 text-red-50 flex overflow-hidden">
      {/* Overlay (desktop + mobile) */}
      <button
        type="button"
        aria-label="Close menu overlay"
        onClick={() => setOpen(false)}
        className={clsx(
          "fixed inset-0 z-40 bg-black/55 transition-opacity",
          open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        )}
      />

      {/* Drawer sidebar (desktop + mobile)  (i had to add here something so it uploads with correct name)*/}
      <div
        className={clsx(
          "fixed z-50 inset-y-0 left-0 w-72 max-w-[85vw] border-r border-white/10 bg-zinc-950",
          "transform transition-transform duration-200",
          open ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <Sidebar onClose={() => setOpen(false)} />
      </div>

      {/* Main */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        <header className="h-14 shrink-0 flex items-center gap-3 px-4 border-b border-white/10 bg-zinc-950/80 backdrop-blur">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center justify-center h-10 w-10 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] active:bg-white/[0.10] transition"
            aria-label="Open menu"
          >
            ☰
          </button>

          <div className="text-lg font-semibold">MedEDU</div>
        </header>

        <main className="flex-1 min-h-0 overflow-hidden p-6">
          <div className="h-full min-h-0">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
