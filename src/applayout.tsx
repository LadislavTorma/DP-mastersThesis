import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import clsx from "clsx";
import Sidebar from "./Sidebar";

export default function AppLayout() {
  const [open, setOpen] = useState(false);        // drawer open, mobil aj PC
  const [collapsed, setCollapsed] = useState(false); // icon-only sidebar na PC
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

  return (
    <div className="h-screen w-full bg-zinc-950 text-zinc-50 flex overflow-hidden">
      {/* Overlay */}
      <button
        type="button"
        aria-label="Close menu overlay"
        onClick={() => setOpen(false)}
        className={clsx(
          "fixed inset-0 z-40 bg-black/50 transition-opacity lg:hidden",
          open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        )}
      />

      {/* Sidebar wrapper */}
      <div
        className={clsx(
          "fixed z-50 inset-y-0 left-0 border-r border-zinc-800 bg-zinc-950",
          "transform transition-transform duration-200 lg:static lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
          collapsed ? "w-14" : "w-64"
        )}
      >
        <Sidebar
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((v) => !v)}
          onClose={() => setOpen(false)}
        />
      </div>

      {/* Main */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        {/* Header like the template */}
        <header className="sticky top-0 z-10 h-16 shrink-0 flex items-center gap-2 px-4 border-b border-zinc-800 bg-zinc-950/95 backdrop-blur supports-[backdrop-filter]:bg-zinc-950/80">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="lg:hidden px-3 py-2 rounded-xl hover:bg-zinc-800/60 active:bg-zinc-800/60 text-zinc-300 hover:text-zinc-50"
            aria-label="Open menu"
          >
            ☰
          </button>

          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-red-400" />
            <span className="text-lg">AnatomIQ</span>
          </div>

          <div className="ml-auto flex items-center gap-2">
            {/* sem si neskôr dáš viewer akcie, zatiaľ nech prázdne */}
          </div>
        </header>

        {/* Content. Dôležité pre Cornerstone: min-h-0 a overflow-hidden */}
        <main className="flex-1 min-h-0 overflow-hidden">
          <div className="h-full min-h-0 p-4">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
