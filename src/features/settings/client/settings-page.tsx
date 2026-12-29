"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useSyncExternalStore } from "react";
import { iconFor } from "@/app/shell/destinations";
import { AiSummaries, SmartSearch, useSearchStatus } from "@/features/answers/client/answer-settings";
import type { AnswerSettings } from "@/features/answers/shared/answers";
import { BackupPanel } from "@/features/backup/client/backup-panel";
import type { BackupStatus } from "@/features/backup/shared/backup";
import { ExportWriting } from "@/features/connections/client/export-writing";
import { PageHeader } from "@/features/help/client/page-header";
import { ImportSetup, isImportChanged } from "@/features/note-import/client/import-setup";
import { WorldTuner } from "@/features/worlds/client/tuner";
import { Message } from "@/ui/controls";
import { Icon, type IconName } from "@/ui/icon";
import { useResource } from "@/ui/use-resource";
import { GeneralSettings } from "./general";
import { useSaving } from "./saving";
import { WritingSettings } from "./writing";

const CATEGORIES = [
  { id: "general", title: "General", icon: "settings" },
  { id: "writing", title: "Writing", icon: "essay" },
  { id: "answers", title: "Search and AI", icon: "search" },
  { id: "worlds", title: "Worlds", icon: "worlds" },
  { id: "data", title: "Your data", icon: "archive" },
] as const satisfies { id: string; title: string; icon: IconName }[];
type Category = (typeof CATEGORIES)[number]["id"];

/** Places inside a category that a link can name. */
const INSIDE: Record<string, Category> = {
  "book-search": "general",
  "cover-search": "general",
  completion: "writing",
  backup: "data",
  "note-import": "data",
  "export-writing": "data",
};

const readHash = () => window.location.hash.slice(1);
function onHash(changed: () => void) {
  // A link of Next.js changes the address without a hashchange. Browsers without the Navigation API keep the
  // category that shows then, and its own links still work.
  const later = () => queueMicrotask(changed);
  const { navigation } = window;
  window.addEventListener("hashchange", changed);
  navigation?.addEventListener("currententrychange", later);
  return () => {
    window.removeEventListener("hashchange", changed);
    navigation?.removeEventListener("currententrychange", later);
  };
}

/** The place in the address, and the category that holds it. */
function usePlace(): { place: string; category: Category } {
  const asked = useSearchParams().get("search");
  const place = useSyncExternalStore(onHash, readHash, () => "");
  const category = CATEGORIES.find(({ id }) => id === place)?.id ?? INSIDE[place];
  return { place, category: category ?? (asked && !place ? "answers" : "general") };
}

export function SettingsPage() {
  const { place, category } = usePlace();
  const saving = useSaving();
  const search = useSearchStatus();
  const answers = useResource<AnswerSettings>("/answers");
  const backup = useResource<BackupStatus>("/backup");
  const { say } = saving;
  // What was saved in one category says nothing about the next.
  useEffect(() => say(null), [category, say]);
  // What loads above a setting would push it away, so a link waits for it.
  const isLoading = (resource: { data: unknown; error: string | null }) => !resource.data && !resource.error;
  const isReady = !isLoading(backup) && !isLoading(answers);
  // A link to one setting opens what holds it and starts there.
  useEffect(() => {
    if (!INSIDE[place] || !isReady) return;
    const target = document.getElementById(place);
    const advanced = target?.closest("details");
    if (advanced) advanced.open = true;
    target?.scrollIntoView({ block: "start" });
    target?.focus({ preventScroll: true });
  }, [place, isReady]);
  const body: Record<Category, ReactNode> = {
    general: <GeneralSettings saving={saving} />,
    writing: <WritingSettings saving={saving} search={search.data?.model.state} />,
    answers: (
      <>
        <SmartSearch resource={search} />
        <hr />
        <AiSummaries resource={answers} />
      </>
    ),
    worlds: <WorldTuner />,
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
              <ImportSetup resource={answers} />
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
            <a key={id} href={`#${id}`} aria-current={id === category ? "true" : undefined}>
              <Icon name={icon} />
              {title}
            </a>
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
          {saving.said && <Message tone={saving.said.tone}>{saving.said.text}</Message>}
        </div>
      </div>
    </>
  );
}
