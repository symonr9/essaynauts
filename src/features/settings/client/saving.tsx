"use client";

import { type ReactNode, useCallback, useState } from "react";
import { messageOf } from "@/ui/api";
import { SwitchRow } from "@/ui/setting-row";
import type { SettingsChange } from "../shared/settings";
import { useSettings } from "./settings-context";

export type Said = { tone: "good" | "bad"; text: string } | null;
export interface Saving {
  /** What the last save came to. */
  said: Said;
  say: (said: Said) => void;
  save: (next: SettingsChange) => Promise<void>;
}

/** Save one choice at a time and say how it went, in one place for the whole page. */
export function useSaving(): Saving {
  const { change } = useSettings();
  const [said, say] = useState<Said>(null);
  const save = useCallback(
    async (next: SettingsChange) => {
      say(null);
      try {
        await change(next);
        say({ tone: "good", text: "Saved." });
      } catch (error) {
        say({ tone: "bad", text: messageOf(error) });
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

/** An on or off setting. It shows its new state at once and goes back if the save fails. */
export function SettingSwitch({ saving, name, ...row }: SettingSwitchProps) {
  const { settings } = useSettings();
  const [pending, setPending] = useState<boolean | null>(null);
  return (
    <SwitchRow
      {...row}
      checked={pending ?? settings[name]}
      onChange={(value) => {
        setPending(value);
        void saving.save({ [name]: value }).finally(() => setPending(null));
      }}
    />
  );
}
