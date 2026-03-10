import { useEffect, useMemo, useState } from "react";

import type { ReactNode } from "react";

export type HelpMode = "intro" | "hint" | "result";

export type TestingHelpModalModel = {
  open: boolean;
  mode: HelpMode;
  title: string;
  subtitle?: string;
  body: ReactNode;
  closeLabel: string;
  openHelp: (mode: HelpMode) => void;
  closeHelp: () => void;
};

export function useTestingHelpModal(params: {
  introSessionKey: string;
  getTitle: (mode: HelpMode) => string;
  getSubtitle?: (mode: HelpMode) => string | undefined;
  getCloseLabel?: (mode: HelpMode) => string;
  renderBody: (mode: HelpMode) => ReactNode;
}) {
  const { introSessionKey, getTitle, getSubtitle, getCloseLabel, renderBody } = params;

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<HelpMode>("intro");

  useEffect(() => {
    try {
      const seen = sessionStorage.getItem(introSessionKey);
      if (!seen) {
        sessionStorage.setItem(introSessionKey, "1");
        setMode("intro");
        setOpen(true);
      }
    } catch {
      // ignore
    }
  }, [introSessionKey]);

  const openHelp = (next: HelpMode) => {
    setMode(next);
    setOpen(true);
  };

  const closeHelp = () => setOpen(false);

  const model: TestingHelpModalModel = useMemo(() => {
    const title = getTitle(mode);
    const subtitle = getSubtitle?.(mode);
    const body = renderBody(mode);
    const closeLabel = getCloseLabel?.(mode) ?? (mode === "intro" ? "Understood" : "Close");

    return { open, mode, title, subtitle, body, closeLabel, openHelp, closeHelp };
  }, [getCloseLabel, getSubtitle, getTitle, mode, open, renderBody]);

  return model;
}
