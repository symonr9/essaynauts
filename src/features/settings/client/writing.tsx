"use client";

import { useState } from "react";
import type { SearchStatus } from "@/features/search/shared/search";
import { Button } from "@/ui/controls";
import { Advanced, SettingRow } from "@/ui/setting-row";
import type { Resource } from "@/ui/use-resource";
import { DEFAULT_MINIMUM, effectiveMinimum, LOWEST_MINIMUM } from "../shared/settings";
import { type Saving, SettingSwitch } from "./saving";
import { PlaceLink } from "./place";
import { useSettings } from "./settings-context";

interface WritingSettingsProps {
  saving: Saving;
  /** Suggestions need smart search. */
  search: Resource<SearchStatus>;
}

export function WritingSettings({ saving, search }: WritingSettingsProps) {
  const { settings } = useSettings();
  const [minimum, setMinimum] = useState(String(settings.completionMinimum));
  const [isAsked, setIsAsked] = useState(false);
  const state = search.data?.model.state;
  const entered = /^\d{1,6}$/.test(minimum) ? Number(minimum) : null;
  return (
    <>
      <SettingSwitch saving={saving} name="sidebarStartsOpen" label="Open the sidebar in new essays" />
      <SettingSwitch
        saving={saving}
        name="autoSources"
        label="Suggestions as you write"
        disabled={state !== "ready"}
        hint={
          !state && search.error ? (
            <>
              Couldn’t check smart search.{" "}
              <Button kind="quiet" onClick={() => void search.reload()}>
                Try again
              </Button>
            </>
          ) : !state || state === "ready" ? (
            "Shows quotes and notes related to the paragraph you’re writing."
          ) : state === "downloading" ? (
            "Ready when smart search finishes downloading."
          ) : (
            <>
              Shows quotes and notes related to the paragraph you’re writing. Needs{" "}
              <PlaceLink to="smart-search">smart search</PlaceLink>.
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
            setIsAsked(entered === null);
            if (entered !== null) saving.save({ completionMinimum: entered }).catch(() => {});
          }}
        >
          <SettingRow
            label="Words needed to finish an essay"
            hint={
              entered !== null && entered < LOWEST_MINIMUM
                ? `Essaynauts will use ${effectiveMinimum(entered)}, the lowest possible.`
                : `You can unlock the essay’s Fauna at this length too. The lowest is ${LOWEST_MINIMUM}.`
            }
            error={isAsked ? "Enter a whole number." : null}
          >
            {(control) => (
              <div className="setting-entry">
                <input
                  {...control}
                  inputMode="numeric"
                  value={minimum}
                  onChange={(event) => {
                    setMinimum(event.target.value);
                    setIsAsked(false);
                  }}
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
