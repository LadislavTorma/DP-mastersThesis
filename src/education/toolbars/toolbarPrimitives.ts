import type { ComponentType } from "react";

export type ToolButton = {
  key: string;
  label: string;
  Icon: ComponentType<{ className?: string }>;
};

export const toolbarBtnBase =
  "inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-100 hover:bg-white/[0.08] active:bg-white/[0.10] transition";

export const toolbarBtnAction =
  "inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.02] text-zinc-200 hover:bg-white/[0.08] active:bg-white/[0.10] transition";

export const toolbarBtnDanger =
  "inline-flex h-10 w-10 items-center justify-center rounded-xl border border-red-400/30 bg-red-500/10 text-red-200 hover:bg-red-500/20 active:bg-red-500/30 transition";