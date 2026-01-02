import { NavLink } from "react-router-dom";
import { useState } from "react";
import clsx from "clsx";

type Props = {
  collapsed: boolean;
  onToggleCollapse: () => void;
  onClose: () => void;
};

export default function Sidebar({ collapsed, onToggleCollapse, onClose }: Props) {
  const [openEdu, setOpenEdu] = useState(true);

  const linkBase =
    "flex items-center gap-2 px-3 py-2 rounded-md hover:bg-zinc-800/60 active:bg-zinc-800/60 transition text-zinc-200";
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    clsx(linkBase, isActive && "bg-zinc-800 text-zinc-50");

  return (
    <aside className="h-full w-full">
      <div className="h-16 flex items-center gap-2 px-3 border-b border-zinc-800">
        <div className="w-2.5 h-2.5 rounded-full bg-red-400" />
        {!collapsed && <span className="text-sm opacity-80">Menu</span>}

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden lg:inline-flex px-2 py-1 rounded-md hover:bg-zinc-800/60 active:bg-zinc-800/60 text-zinc-300 hover:text-zinc-50"
            aria-label="Toggle collapse"
            title="Collapse"
          >
            {collapsed ? "▸" : "◂"}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="lg:hidden px-2 py-1 rounded-md hover:bg-zinc-800/60 active:bg-zinc-800/60 text-zinc-300 hover:text-zinc-50"
            aria-label="Close"
          >
            ✕
          </button>
        </div>
      </div>

      <nav className="p-2 text-sm space-y-1 overflow-y-auto h-[calc(100%-64px)]">
        <NavLink to="/user" className={linkClass} onClick={onClose}>
          <span aria-hidden>👤</span>
          {!collapsed && <span>User</span>}
        </NavLink>

        <NavLink to="/viewer" className={linkClass} onClick={onClose}>
          <span aria-hidden>🧩</span>
          {!collapsed && <span>Viewer</span>}
        </NavLink>

        <button
          type="button"
          className={clsx(linkBase, "w-full justify-between")}
          onClick={() => setOpenEdu((v) => !v)}
          aria-expanded={openEdu}
        >
          <span className="flex items-center gap-2">
            <span aria-hidden>🎓</span>
            {!collapsed && <span>Education</span>}
          </span>
          {!collapsed && <span className="opacity-60">{openEdu ? "▾" : "▸"}</span>}
        </button>

        {openEdu && !collapsed && (
          <div className="ml-6 space-y-1">
            <NavLink to="/edu" className={linkClass} onClick={onClose}>
              Overview
            </NavLink>
            <NavLink to="/edu/lessons" className={linkClass} onClick={onClose}>
              Lessons
            </NavLink>
            <NavLink to="/edu/quizzes" className={linkClass} onClick={onClose}>
              Quizzes
            </NavLink>
          </div>
        )}
      </nav>
    </aside>
  );
}
