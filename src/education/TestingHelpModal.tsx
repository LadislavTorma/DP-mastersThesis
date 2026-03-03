import type { ReactNode } from "react";

const btn =
  "inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-zinc-100 hover:bg-white/[0.08] active:bg-white/[0.10] transition disabled:opacity-40 disabled:pointer-events-none";

interface TestingHelpModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  body: ReactNode;
  onClose: () => void;
  closeLabel?: string;
}

export default function TestingHelpModal({
  open,
  title,
  subtitle,
  body,
  onClose,
  closeLabel = "Zavrieť",
}: TestingHelpModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4">
      <div className="my-4 flex w-full max-w-2xl max-h-[calc(100vh-2rem)] flex-col rounded-2xl border border-white/10 bg-zinc-900/95 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-lg font-semibold text-zinc-100">{title}</div>
            {subtitle ? <div className="mt-1 text-sm text-zinc-400">{subtitle}</div> : null}
          </div>
          <button className={btn} onClick={onClose}>
            {closeLabel}
          </button>
        </div>

        <div className="mt-5 min-h-0 flex-1 overflow-y-auto pr-1">
          <div className="grid gap-4 text-sm text-zinc-200">{body}</div>
        </div>
      </div>
    </div>
  );
}
