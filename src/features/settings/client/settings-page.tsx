"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useRef } from "react";
import { iconFor } from "@/app/shell/destinations";
import { AiSummaries, SmartSearch, useSearchStatus } from "@/features/answers/client/answer-settings";
import { useAnswers } from "@/features/answers/client/use-answers";
import { refreshDesigns } from "@/features/worlds/client/design-line";
import { BackupPanel } from "@/features/backup/client/backup-panel";
import type { BackupStatus } from "@/features/backup/shared/backup";
import { ExportWriting } from "@/features/connections/client/export-writing";
import { PageHeader } from "@/features/help/client/page-header";
import { ImportSetup, isImportChanged } from "@/features/note-import/client/import-setup";
import { FindSettings } from "@/features/worlds/client/find-settings";
import { WorldTuner } from "@/features/worlds/client/tuner";
import { Message, Notice } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { useResource } from "@/ui/use-resource";
import { GeneralSettings } from "./general";
import { CATEGORIES, type Category, INSIDE, PlaceLink, usePlace } from "./place";
import { useSaving } from "./saving";
import { WritingSettings } from "./writing";

export function SettingsPage() {
  const { place, category } = usePlace();
  const saving = useSaving();
  const search = useSearchStatus();
  const answers = useAnswers();
  const backup = useResource<BackupStatus>("/backup");
  const { say } = saving;
  // A new key, model or limit can let creatures that wait go on. Reading the same settings again changes nothing.
  const chosen = answers.data && JSON.stringify(answers.data);
  useEffect(() => {
    if (chosen) refreshDesigns().catch(() => {});
  }, [chosen]);
  const current = useRef(category);
  // What was saved in one category says nothing about the next. A failure stays until something else is saved.
  useEffect(() => {
    current.current = category;
    say((now) => (now?.tone === "bad" ? now : null));
  }, [category, say]);
  /** A panel shows its own failures. Say it here too when the reader has moved on. */
  const failedIn = (id: Category, text: string) => () => {
    if (current.current !== id) say({ tone: "bad", text });
  };
  const isLoading = (resource: { data: unknown; error: string | null }) => !resource.data && !resource.error;
  // What loads above a setting would push it away, so a link waits for it.
  const isReady =
    INSIDE[place] === "data"
      ? !isLoading(backup) && !isLoading(answers)
      : INSIDE[place] !== "answers" || (!isLoading(search) && !isLoading(answers));
  const arrived = useRef("");
  const waited = useRef("");
  // A link to one setting opens what holds it and starts there.
  useEffect(() => {
    if (arrived.current === place) return;
    if (!INSIDE[place]) arrived.current = "";
    if (INSIDE[place] && !isReady) waited.current = place;
    if (!INSIDE[place] || !isReady) return;
    arrived.current = place;
    // The reader began elsewhere while this loaded. The link that led here does not count.
    const begun = waited.current === place ? ", button, summary, a" : "";
    waited.current = "";
    const at = document.activeElement?.closest(
      `.settings-panel:not([hidden]) :is(input, select, textarea${begun})`,
    );
    if (at && at.getAttribute("href") !== `#${place}`) return;
    const target = document.getElementById(place);
    const advanced = target?.closest("details");
    if (advanced) advanced.open = true;
    target?.scrollIntoView({ block: "start" });
    target?.focus({ preventScroll: true });
  }, [place, isReady]);
  const body: Record<Category, ReactNode> = {
    general: (
      <GeneralSettings
        saving={saving}
        onFailed={failedIn("general", "Your choice of where to find covers wasn’t saved.")}
      />
    ),
    writing: <WritingSettings saving={saving} search={search} />,
    answers: (
      <>
        <SmartSearch resource={search} />
        <hr />
        <AiSummaries
          resource={answers}
          onFailed={failedIn("answers", "Your change in Search and AI wasn’t saved.")}
        />
      </>
    ),
    worlds: (
      <>
        <FindSettings saving={saving} />
        <hr />
        <WorldTuner
          answers={answers}
          say={say}
          onFailed={failedIn("worlds", "Your change in Planets wasn’t saved.")}
        />
      </>
    ),
    data: (
      <>
        <section className="stack-tight" aria-labelledby="import">
          <h3 id="import">Import</h3>
          <p>Bring in your library from Goodreads, Letterboxd or IMDb, or notes from another app.</p>
          <div className="row">
            <Link className="button" href="/library/import">
              Import a library
            </Link>
            <Link className="button" href="/import/notes">
              Import notes
            </Link>
          </div>
        </section>
        <BackupPanel
          resource={backup}
          isAdvancedChanged={answers.data !== undefined && isImportChanged(answers.data)}
          advanced={
            <section className="stack" aria-labelledby="note-import">
              <h3 id="note-import" tabIndex={-1}>
                Sorting imported notes
              </h3>
              <ImportSetup
                resource={answers}
                onFailed={failedIn("data", "Your change to sorting imported notes wasn’t saved.")}
              />
            </section>
          }
        >
          <ExportWriting />
        </BackupPanel>
      </>
    ),
  };
  return (
    <>
      <PageHeader title="Settings" icon={iconFor("/settings")} help="settings" />
      <div className="settings">
        <nav className="settings-nav" aria-label="Settings">
          {CATEGORIES.map(({ id, title, icon }) => (
            <PlaceLink key={id} to={id} aria-current={id === category ? "true" : undefined}>
              <Icon name={icon} />
              {title}
            </PlaceLink>
          ))}
        </nav>
        <div className="stack">
          {/* Every category stays on the page, so words typed in one are there on the way back. */}
          {CATEGORIES.map(({ id, title }) => (
            <section
              key={id}
              className="panel stack settings-panel"
              hidden={id !== category}
              aria-labelledby={`${id}-title`}
            >
              <h2 id={`${id}-title`}>{title}</h2>
              {body[id]}
            </section>
          ))}
          <div className="settings-said">
            <Notice>{saving.said?.tone === "good" && saving.said.text}</Notice>
            {saving.said?.tone === "bad" && <Message tone="bad">{saving.said.text}</Message>}
          </div>
        </div>
      </div>
    </>
  );
}
