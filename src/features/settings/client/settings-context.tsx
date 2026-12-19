"use client";

import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { api } from "@/ui/api";
import type { Settings, SettingsChange } from "../shared/settings";

interface SettingsValue {
  settings: Settings;
  change: (change: SettingsChange) => Promise<void>;
}

const SettingsContext = createContext<SettingsValue | null>(null);

/** Holds the saved settings. The page changes only after the server confirms the write. */
export function SettingsProvider({ initial, children }: { initial: Settings; children: ReactNode }) {
  const [settings, setSettings] = useState(initial);
  const change = useCallback(async (next: SettingsChange) => {
    const saved = await api<Settings>("PATCH", "/settings", next);
    setSettings(saved);
    document.documentElement.dataset.theme = saved.theme;
    document.documentElement.dataset.motion = saved.motion;
  }, []);
  const value = useMemo(() => ({ settings, change }), [settings, change]);
  return <SettingsContext value={value}>{children}</SettingsContext>;
}

export function useSettings(): SettingsValue {
  const value = useContext(SettingsContext);
  if (!value) throw new Error("useSettings needs a SettingsProvider");
  return value;
}
