"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { messageOf } from "@/ui/api";
import { SwitchRow } from "@/ui/setting-row";
import type { SettingsChange } from "../shared/settings";
import { useSettings } from "./settings-context";

export type Said = { tone: "good" | "bad"; text: string } | null;
export interface Saving {
  /** What the last save came to. */
  said: Said;
  say: (said: Said) => void;
  /** Says how it went, and rejects when it failed. */
  save: (next: SettingsChange) => Promise<void>;
}

/** Save one choice at a time and say how it went, in one place for the whole page. */
export function useSaving(): Saving {
  const { change } = useSettings();
  const [said, say] = useState<Said>(null);
  /** Saves under way, and whether one of them failed. A later one that works must not hide that. */
  const open = useRef({ count: 0, failed: false });
  useEffect(() => {
    if (said?.tone !== "good") return;
    const timer = setTimeout(() => say(null), 4000);
    return () => clearTimeout(timer);
  }, [said]);
  const save = useCallback(
    async (next: SettingsChange) => {
      const now = open.current;
      if (now.count === 0) {
        now.failed = false;
        say(null);
      }
      now.count += 1;
      try {
        await change(next);
        if (!now.failed) say({ tone: "good", text: "Saved." });
      } catch (error) {
        now.failed = true;
        say({ tone: "bad", text: messageOf(error) });
        throw error;
      } finally {
        now.count -= 1;
      }
    },
    [change],
  );
  return { said, say, save };
}

type Choice =
  "sidebarStartsOpen" | "railCollapsed" | "bookSearch" | "quoteCovers" | "noteCovers" | "autoSources";
interface SettingSwitchProps {
  saving: Saving;
  name: Choice;
  label: string;
  hint?: ReactNode;
  disabled?: boolean;
}

/** An on or off setting. One that cannot work yet shows as off and keeps its choice. It shows its new state at once and goes back if the save fails. */
export function SettingSwitch({ saving, name, ...row }: SettingSwitchProps) {
  const { settings } = useSettings();
  const [pending, setPending] = useState<boolean | null>(null);
  const latest = useRef(0);
  return (
    <SwitchRow
      {...row}
      checked={!row.disabled && (pending ?? settings[name])}
      onChange={(value) => {
        const mine = ++latest.current;
        setPending(value);
        saving
          .save({ [name]: value })
          .catch(() => {})
          .finally(() => mine === latest.current && setPending(null));
      }}
    />
  );
}
