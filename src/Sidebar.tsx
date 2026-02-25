import { NavLink } from "react-router-dom";
import { useState } from "react";
import clsx from "clsx";
import { useAuth } from "./auth/AuthContext";

type Props = {
  onClose: () => void;
};

export default function Sidebar({ onClose }: Props) {
  const [openEdu, setOpenEdu] = useState(false);
  const { role, user, logout, isLoading } = useAuth();

  const linkBase =
    "flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-white/[0.06] active:bg-white/[0.10] transition text-sm";
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    clsx(linkBase, isActive && "bg-white/[0.10]");

  return (
    <aside className="h-full w-full flex flex-col">
      <div className="h-14 flex items-center gap-2 px-4 border-b border-white/10">
        <div className="text-sm font-semibold tracking-wide">MedEDU</div>

        <button
          type="button"
          onClick={onClose}
          className="ml-auto inline-flex items-center justify-center h-9 w-9 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] active:bg-white/[0.10] transition"
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      <nav className="p-3 space-y-1 overflow-y-auto flex-1">
        <NavLink to="/about" className={linkClass} onClick={onClose}>
          <span className="opacity-80"></span>
          <span>Home</span>
        </NavLink>

        <NavLink to="/user" className={linkClass} onClick={onClose}>
          <span className="opacity-80"></span>
          <span>Dashboard</span>
        </NavLink>

        <NavLink to="/viewer" className={linkClass} onClick={onClose}>
          <span className="opacity-80"></span>
          <span>Viewer</span>
        </NavLink>

        <button
          type="button"
          className={clsx(linkBase, "w-full justify-between")}
          onClick={() => setOpenEdu((v) => !v)}
          aria-expanded={openEdu}
        >
          <span className="flex items-center gap-3">
            <span className="opacity-80"></span>
            <span>Education</span>
          </span>
          <span className="opacity-60">{openEdu ? "▾" : "▸"}</span>
        </button>

        {openEdu && (
          <div className="ml-8 space-y-1">
            <NavLink to="/education/learning" className={linkClass} onClick={onClose}>
              Learning
            </NavLink>
            <NavLink to="/education/testing" className={linkClass} onClick={onClose}>
              Testing
            </NavLink>
          </div>
        )}
      </nav>

      <div className="border-t border-white/10 p-3">
        <div className="mb-2 text-xs text-zinc-400">
          {user?.fullName} · {role === "PROFESSOR" ? "Professor" : "Student"}
        </div>
        <button
          type="button"
          onClick={() => {
            void logout();
            onClose();
          }}
          disabled={isLoading}
          className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-left text-sm hover:bg-white/[0.08] disabled:opacity-40"
        >
          Logout
        </button>
      </div>
    </aside>
  );
}
