"use client";

import { useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import { BackupPanel } from "@/features/backup/client/backup-panel";
import { type Mode, SearchModes } from "@/features/answers/client/search-modes";
import { ImportSetup } from "@/features/note-import/client/import-setup";
import { ExportWriting } from "@/features/connections/client/export-writing";
import { messageOf } from "@/ui/api";
import { Button, ChoiceGroup, Field, Message } from "@/ui/controls";
import { Fold } from "@/ui/fold";
import { ENGINES, isOwnAddress } from "@/features/library/shared/cover-search";
import { WorldTuner } from "@/features/worlds/client/tuner";
import { PageHeader } from "@/features/help/client/page-header";
import { effectiveMinimum, LOWEST_MINIMUM, type SettingsChange } from "../shared/settings";
import { useSettings } from "./settings-context";

const SECTIONS = [
  ["appearance", "Appearance"],
  ["completion", "Essays"],
  ["worlds", "Worlds"],
  ["answers", "Search and summaries"],
  ["note-import", "Importing notes"],
  ["book-search", "Library search"],
  ["cover-search", "Cover search"],
  ["backup", "Backup"],
  ["export-writing", "Your files"],
] as const;

type Choice = "sidebarStartsOpen" | "railCollapsed" | "bookSearch" | "quoteCovers" | "noteCovers";
const LAYOUT: { key: Choice; label: string }[] = [
  { key: "sidebarStartsOpen", label: "Start new essays with the writing sidebar shown" },
  { key: "railCollapsed", label: "Show the navigation rail as icons only" },
  { key: "quoteCovers", label: "Show the cover of the work on Quotes" },
  { key: "noteCovers", label: "Show the cover of the work on other Notes" },
];

export function SettingsPage() {
  const { settings, change } = useSettings();
  const [result, setResult] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  /** Rises when the reader changes the model, which another section shows too. */
  const [modelTurn, setModelTurn] = useState(0);
  const [searchMode, setSearchMode] = useState<Mode | null>(null);
  const [minimum, setMinimum] = useState(String(settings.completionMinimum));
  const [contact, setContact] = useState(settings.lookupContact ?? "");
  const [contactError, setContactError] = useState<string | null>(null);
  /** A layout choice shows at once and goes back if its save fails. */
  const [pending, setPending] = useState<Partial<Record<Choice, boolean>>>({});
  const entered = /^\d{1,6}$/.test(minimum) ? Number(minimum) : null;
  const save = async (next: SettingsChange) => {
    setResult(null);
    try {
      await change(next);
      setResult({ tone: "good", text: "Saved." });
      return true;
    } catch (error) {
      setResult({ tone: "bad", text: messageOf(error) });
      return false;
    }
  };
  /** A checkbox shows its new state at once and goes back if the save fails. */
  const toggle = (key: Choice, value: boolean) => {
    setPending((now) => ({ ...now, [key]: value }));
    void save({ [key]: value }).finally(() => setPending((now) => ({ ...now, [key]: undefined })));
  };
  const saveContact = async () => {
    if (contact.trim() === (settings.lookupContact ?? "")) return;
    setContactError(null);
    setResult(null);
    try {
      await change({ lookupContact: contact });
      setResult({ tone: "good", text: "Saved." });
    } catch (error) {
      setContactError(messageOf(error));
    }
  };
  return (
    <>
      <PageHeader title="Settings" icon={iconFor("/settings")} help="settings" />
      <nav className="jump" aria-label="Settings sections">
        {SECTIONS.map(([id, label]) => (
          <a key={id} href={`#${id}`}>
            {label}
          </a>
        ))}
      </nav>
      <Fold panel id="appearance" title="Appearance">
        <ChoiceGroup
          legend="Theme"
          name="theme"
          value={settings.theme}
          onChange={(theme) => void save({ theme })}
          options={[
            { value: "night", label: "Night", hint: "Dark pages with lavender accents." },
            { value: "day", label: "Day", hint: "Pale pages with violet accents." },
          ]}
        />
        <ChoiceGroup
          legend="Movement"
          name="motion"
          value={settings.motion}
          onChange={(motion) => void save({ motion })}
          options={[
            { value: "system", label: "Follow this device", hint: "Uses your reduced motion setting." },
            { value: "reduced", label: "Reduced", hint: "Shows the final state of every change." },
            { value: "paused", label: "Paused", hint: "Stops ongoing decoration." },
          ]}
        />
        <fieldset className="field">
          <legend>Layout</legend>
          <div className="grid">
            {LAYOUT.map(({ key, label }) => (
              <label key={key} className="choice">
                <input
                  type="checkbox"
                  checked={pending[key] ?? settings[key]}
                  onChange={(event) => toggle(key, event.target.checked)}
                />
                <span>
                  <strong>{label}</strong>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </Fold>
      <Fold panel id="completion" title="Finishing an essay">
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            if (entered !== null) void save({ completionMinimum: entered });
          }}
        >
          <Field
            label="Words needed to unlock Fauna or mark an essay complete"
            hint={`The lowest possible is ${LOWEST_MINIMUM}. Essays already complete stay complete.`}
            error={entered === null ? "Enter a whole number." : null}
          >
            {(control) => (
              <input
                {...control}
                inputMode="numeric"
                value={minimum}
                onChange={(event) => setMinimum(event.target.value)}
              />
            )}
          </Field>
          {entered !== null && entered < LOWEST_MINIMUM && (
            <p className="small">Essaynauts will use {effectiveMinimum(entered)} words.</p>
          )}
          <div>
            <Button type="submit">Save the minimum</Button>
          </div>
        </form>
      </Fold>
      <Fold panel id="worlds" title="Planets, Flora and Fauna">
        <WorldTuner />
      </Fold>
      <Fold panel id="answers" title="Search and summaries">
        <SearchModes
          mode={searchMode}
          onMode={setSearchMode}
          onSaved={() => setModelTurn((turn) => turn + 1)}
        />
      </Fold>
      <Fold panel id="note-import" title="Importing notes">
        <ImportSetup turn={modelTurn} onChooseModel={() => setSearchMode("answers")} />
      </Fold>
      <Fold panel id="book-search" title="Library search">
        <label className="choice">
          <input
            type="checkbox"
            aria-describedby="book-search-hint"
            checked={pending.bookSearch ?? settings.bookSearch}
            onChange={(event) => toggle("bookSearch", event.target.checked)}
          />
          <span>
            <strong>Search for details when adding to your library</strong>
            <span id="book-search-hint" className="choice-hint small quiet">
              Fill in the details from a search, or from the page of an article or a talk, in Add to library.
            </span>
          </span>
        </label>
        <form
          className="row row-end"
          // The server explains a wrong address in the same words after a blur or a submit.
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void saveContact();
          }}
        >
          <Field
            label="Contact email for Open Library (optional)"
            hint="Open Library can use this to reach you about heavy use."
            error={contactError}
          >
            {(control) => (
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
                  setContactError(null);
                }}
                onBlur={() => void saveContact()}
              />
            )}
          </Field>
          <Button type="submit">Save the email</Button>
        </form>
      </Fold>
      <Fold panel id="cover-search" title="Cover search">
        <CoverSearch />
      </Fold>
      {result && <Message tone={result.tone}>{result.text}</Message>}
      <BackupPanel />
      <ExportWriting />
    </>
  );
}

/** Choose where Search the web looks for a cover. */
function CoverSearch() {
  const { settings, change } = useSettings();
  const isOwn = isOwnAddress(settings.imageSearch);
  const [own, setOwn] = useState(isOwn);
  const [address, setAddress] = useState(isOwn ? settings.imageSearch : "");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState("");
  const save = async (imageSearch: string) => {
    setError(null);
    setDone("");
    try {
      await change({ imageSearch });
      setDone("Saved.");
    } catch (reason) {
      setError(messageOf(reason));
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
      <Field label="Look for covers with" error={own ? null : error}>
        {(control) => (
          <select
            {...control}
            value={own ? "own" : settings.imageSearch}
            onChange={(event) => {
              const isNext = event.target.value === "own";
              setOwn(isNext);
              if (!isNext) void save(event.target.value);
            }}
          >
            {ENGINES.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
            <option value="own">My own address</option>
          </select>
        )}
      </Field>
      {own && (
        <div className="row row-end">
          <Field
            label="Search address"
            hint="Put %s where the words go, such as https://example.com/images?q=%s."
            error={error}
          >
            {(control) => (
              <input
                {...control}
                type="url"
                data-long=""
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
            )}
          </Field>
          <Button type="submit">Save the address</Button>
        </div>
      )}
      <p className="small quiet" role="status">
        {done}
      </p>
    </form>
  );
}
