"use client";

import { useState } from "react";
import type { SearchStatus } from "@/features/search/shared/search";
import { Button } from "@/ui/controls";
import { Advanced, SettingRow } from "@/ui/setting-row";
import { DEFAULT_MINIMUM, effectiveMinimum, LOWEST_MINIMUM } from "../shared/settings";
import { type Saving, SettingSwitch } from "./saving";
import { useSettings } from "./settings-context";

interface WritingSettingsProps {
  saving: Saving;
  /** Suggestions need smart search. Undefined until its state is known. */
  search: SearchStatus["model"]["state"] | undefined;
}

export function WritingSettings({ saving, search }: WritingSettingsProps) {
  const { settings } = useSettings();
  const [minimum, setMinimum] = useState(String(settings.completionMinimum));
  const entered = /^\d{1,6}$/.test(minimum) ? Number(minimum) : null;
  return (
    <>
      <SettingSwitch saving={saving} name="sidebarStartsOpen" label="Open the sidebar in new essays" />
      <SettingSwitch
        saving={saving}
        name="autoSources"
        label="Suggest sources as I write"
        disabled={search !== "ready"}
        hint={
          search === undefined || search === "ready" ? (
            "Shows quotes and notes related to the paragraph you’re writing."
          ) : search === "downloading" ? (
            "Ready when smart search finishes downloading."
          ) : (
            <>
              Shows quotes and notes related to the paragraph you’re writing. Needs{" "}
              <a href="#answers">smart search</a>.
            </>
          )
        }
      />
      <Advanced isChanged={settings.completionMinimum !== DEFAULT_MINIMUM}>
        <form
          id="completion"
          tabIndex={-1}
          onSubmit={(event) => {
            event.preventDefault();
            if (entered !== null) void saving.save({ completionMinimum: entered });
          }}
        >
          <SettingRow
            label="Words needed to finish an essay"
            hint={
              entered !== null && entered < LOWEST_MINIMUM
                ? `Essaynauts will use ${effectiveMinimum(entered)}, the lowest possible.`
                : `This also unlocks the essay’s Fauna. The lowest is ${LOWEST_MINIMUM}.`
            }
            error={entered === null ? "Enter a whole number." : null}
          >
            {(control) => (
              <div className="setting-entry">
                <input
                  {...control}
                  inputMode="numeric"
                  value={minimum}
                  onChange={(event) => setMinimum(event.target.value)}
                />
                <Button type="submit" aria-label="Save word minimum">
                  Save
                </Button>
              </div>
            )}
          </SettingRow>
        </form>
      </Advanced>
    </>
  );
}
