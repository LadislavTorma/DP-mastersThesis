import type { ReactNode } from "react";

export const testingBtnClassName =
  "inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-zinc-100 hover:bg-white/[0.08] active:bg-white/[0.10] transition disabled:opacity-40 disabled:pointer-events-none";

export type TestingCaseListItem = {
  caseId: string;
  title: string;
  subtitle?: string;
  badgeText?: string;
  badgeClassName?: string;
};

export type TestingLeftPanelProps = {
  headerTitle: string;
  headerSubtitle?: string;
  headerTag?: string;
  alert?: ReactNode;

  cases: TestingCaseListItem[];
  activeCaseIndex: number;
  isLoading?: boolean;
  onSelectCase: (index: number) => void;
  onReloadActiveCase?: () => void;

  activeTaskTitle: string;
  activeTaskHint?: string;

  taskActionButton?: ReactNode;
  actions?: ReactNode;
  extraSections?: ReactNode;
  footerActions?: ReactNode;
  inlineActiveDetails?: boolean;
  showStandaloneDetails?: boolean;
};

export default function TestingLeftPanel({
  headerTitle,
  headerSubtitle,
  headerTag,
  alert,
  cases,
  activeCaseIndex,
  isLoading,
  onSelectCase,
  onReloadActiveCase,
  activeTaskTitle,
  activeTaskHint,
  taskActionButton,
  actions,
  extraSections,
  footerActions,
  inlineActiveDetails,
  showStandaloneDetails = true,
}: TestingLeftPanelProps) {
  return (
    <div className="h-full min-h-0 overflow-auto border-r border-white/10 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-zinc-50">{headerTitle}</div>
          {headerSubtitle ? <div className="mt-1 text-xs text-zinc-400">{headerSubtitle}</div> : null}
        </div>

        {headerTag ? (
          <span className="rounded-md border border-white/10 bg-black/20 px-2 py-1 text-[11px] text-zinc-300">
            {headerTag}
          </span>
        ) : null}
      </div>

      {alert ? <div className="mt-4">{alert}</div> : null}

      <div className="mt-5 grid gap-3">
        <div className="text-xs font-semibold text-zinc-300">Úlohy</div>

        <div className="grid gap-2">
          {cases.map((c, idx) => {
            const isActive = idx === activeCaseIndex;
            if (inlineActiveDetails && isActive) {
              return (
                <div
                  key={c.caseId}
                  className="w-full rounded-xl border border-white/10 bg-black/10 p-3 text-left ring-2 ring-white/10"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      className="text-sm font-semibold text-zinc-100 hover:text-zinc-50"
                      disabled={!!isLoading}
                      onClick={() => {
                        if (isLoading) return;
                        onReloadActiveCase?.();
                      }}
                    >
                      {c.title}
                    </button>
                    {c.badgeText ? (
                      <span
                        className={
                          "rounded-md border px-2 py-0.5 text-[11px] " +
                          (c.badgeClassName ?? "border-white/10 bg-black/20 text-zinc-300")
                        }
                      >
                        {c.badgeText}
                      </span>
                    ) : null}
                  </div>
                  {c.subtitle ? <div className="mt-1 text-xs text-zinc-400">{c.subtitle}</div> : null}

                  <div className="mt-3 grid gap-2">
                    {taskActionButton ? <div className="flex justify-end">{taskActionButton}</div> : null}
                    {activeTaskHint ? <div className="text-xs text-zinc-400">{activeTaskHint}</div> : null}

                    <div className="mt-2 grid gap-2">{actions}</div>

                    {extraSections ? <div className="mt-2 grid gap-2">{extraSections}</div> : null}

                    {footerActions ? <div className="mt-3 grid gap-2">{footerActions}</div> : null}
                  </div>
                </div>
              );
            }

            return (
              <button
                key={c.caseId}
                className={
                  "w-full rounded-xl border border-white/10 bg-black/10 p-3 text-left hover:bg-white/[0.06] transition " +
                  (isActive ? "ring-2 ring-white/10" : "")
                }
                disabled={!!isLoading}
                onClick={() => {
                  if (isLoading) return;
                  if (isActive) {
                    onReloadActiveCase?.();
                    return;
                  }
                  onSelectCase(idx);
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-zinc-100">{c.title}</div>
                  {c.badgeText ? (
                    <span
                      className={
                        "rounded-md border px-2 py-0.5 text-[11px] " +
                        (c.badgeClassName ?? "border-white/10 bg-black/20 text-zinc-300")
                      }
                    >
                      {c.badgeText}
                    </span>
                  ) : null}
                </div>
                {c.subtitle ? <div className="mt-1 text-xs text-zinc-400">{c.subtitle}</div> : null}
              </button>
            );
          })}
        </div>

        {!inlineActiveDetails && showStandaloneDetails ? (
          <div className="mt-2 grid gap-2 rounded-xl border border-white/10 bg-black/10 p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="text-sm font-semibold text-zinc-100">{activeTaskTitle}</div>
              {taskActionButton ?? null}
            </div>
            {activeTaskHint ? <div className="text-xs text-zinc-400">{activeTaskHint}</div> : null}

            <div className="mt-2 grid gap-2">{actions}</div>

            {extraSections ? <div className="mt-2 grid gap-2">{extraSections}</div> : null}

            {footerActions ? <div className="mt-3 grid gap-2">{footerActions}</div> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
