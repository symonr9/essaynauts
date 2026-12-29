"use client";

import { useRef, useState } from "react";
import { ENGINES, isOwnAddress } from "@/features/library/shared/cover-search";
import { messageOf } from "@/ui/api";
import { Button } from "@/ui/controls";
import { Advanced, SettingRow } from "@/ui/setting-row";
import { usePending } from "@/ui/use-pending";
import type { Settings } from "../shared/settings";
import { type Saving, SettingSwitch } from "./saving";
import { useSettings } from "./settings-context";

const THEMES: { value: Settings["theme"]; label: string }[] = [
  { value: "night", label: "Night (dark)" },
  { value: "day", label: "Day (light)" },
];
const MOTIONS: { value: Settings["motion"]; label: string }[] = [
  { value: "system", label: "Use device setting" },
  { value: "reduced", label: "Reduced" },
  { value: "paused", label: "Off" },
];

interface GeneralProps {
  saving: Saving;
  /** The search for covers shows its own failure. Called as well, for when the reader has moved on. */
  onFailed: () => void;
}

export function GeneralSettings({ saving, onFailed }: GeneralProps) {
  const { settings } = useSettings();
  const [theme, holdTheme] = usePending(settings.theme);
  const [motion, holdMotion] = usePending(settings.motion);
  const isChanged =
    !settings.noteCovers ||
    !settings.bookSearch ||
    settings.lookupContact !== null ||
    settings.imageSearch !== ENGINES[0].value;
  return (
    <>
      <SettingRow label="Theme">
        {(control) => (
          <select
            {...control}
            value={theme}
            onChange={(event) => {
              const next = event.target.value as Settings["theme"];
              holdTheme(next, saving.save({ theme: next }));
            }}
          >
            {THEMES.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        )}
      </SettingRow>
      <SettingRow label="Animations">
        {(control) => (
          <select
            {...control}
            value={motion}
            onChange={(event) => {
              const next = event.target.value as Settings["motion"];
              holdMotion(next, saving.save({ motion: next }));
            }}
          >
            {MOTIONS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        )}
      </SettingRow>
      <SettingSwitch saving={saving} name="railCollapsed" label="Compact menu" hint="Show only icons." />
      <SettingSwitch saving={saving} name="quoteCovers" label="Show covers on quotes" />
      <Advanced isChanged={isChanged}>
        <SettingSwitch saving={saving} name="noteCovers" label="Show covers on other notes" />
        <div id="book-search" tabIndex={-1}>
          <SettingSwitch
            saving={saving}
            name="bookSearch"
            label="Look up details online"
            hint="Search for titles, covers and dates when you add something to your library."
          />
        </div>
        <Contact saving={saving} />
        <div id="cover-search" tabIndex={-1}>
          <CoverSearch saving={saving} onFailed={onFailed} />
        </div>
      </Advanced>
    </>
  );
}

function Contact({ saving }: { saving: Saving }) {
  const { settings, change } = useSettings();
  const [contact, setContact] = useState(settings.lookupContact ?? "");
  const [error, setError] = useState<string | null>(null);
  /** What was sent last, so going back to the first address while a save runs is sent too. */
  const sent = useRef(contact);
  const save = async () => {
    const next = contact.trim();
    if (next === sent.current) return;
    const before = sent.current;
    sent.current = next;
    setError(null);
    saving.say(null);
    try {
      await change({ lookupContact: next });
      saving.say({ tone: "good", text: "Saved." });
    } catch (reason) {
      if (sent.current === next) sent.current = before;
      setError(messageOf(reason));
      // Leaving the field for another category also saves, and its own message is out of sight by then.
      saving.say({ tone: "bad", text: "Your contact email wasn’t saved." });
    }
  };
  return (
    <form
      // The server explains a wrong address in the same words after a blur or a submit.
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <SettingRow
        label="Contact email for Open Library (optional)"
        hint="Sent with your book searches, so Open Library can reach you about heavy use."
        error={error}
      >
        {(control) => (
          <div className="setting-entry">
            <input
              {...control}
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={254}
              value={contact}
              onChange={(event) => {
                setContact(event.target.value);
                setError(null);
              }}
              onBlur={() => void save()}
            />
            <Button type="submit" aria-label="Save contact email">
              Save
            </Button>
          </div>
        )}
      </SettingRow>
    </form>
  );
}

/** Choose where Search the web looks for a cover. */
function CoverSearch({ saving, onFailed }: GeneralProps) {
  const { settings, change } = useSettings();
  const isOwn = isOwnAddress(settings.imageSearch);
  const [own, setOwn] = useState(isOwn);
  const [pending, setPending] = useState<string | null>(null);
  const [address, setAddress] = useState(isOwn ? settings.imageSearch : "");
  const [error, setError] = useState<string | null>(null);
  const save = async (imageSearch: string) => {
    setError(null);
    saving.say(null);
    try {
      await change({ imageSearch });
      saving.say({ tone: "good", text: "Saved." });
      return true;
    } catch (reason) {
      setError(messageOf(reason));
      onFailed();
      return false;
    }
  };
  return (
    <form
      className="stack"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save(address);
      }}
    >
      <SettingRow label="Search for covers on" error={own ? null : error}>
        {(control) => (
          <select
            {...control}
            value={own ? "own" : (pending ?? settings.imageSearch)}
            onChange={(event) => {
              const isNext = event.target.value === "own";
              setOwn(isNext);
              if (isNext) return;
              const engine = event.target.value;
              setPending(engine);
              void save(engine).then((ok) => {
                setPending(null);
                if (!ok) setOwn(isOwn);
              });
            }}
          >
            {ENGINES.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
            <option value="own">Another site</option>
          </select>
        )}
      </SettingRow>
      {own && (
        <SettingRow
          label="Search address"
          hint="Use %s where the search words go, like https://example.com/images?q=%s."
          error={error}
        >
          {(control) => (
            <div className="setting-entry">
              <input
                {...control}
                type="url"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={500}
                value={address}
                onChange={(event) => {
                  setAddress(event.target.value);
                  setError(null);
                }}
              />
              <Button type="submit" aria-label="Save search address">
                Save
              </Button>
            </div>
          )}
        </SettingRow>
      )}
    </form>
  );
}
