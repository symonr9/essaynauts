"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, type Ref, useEffect, useRef, useState } from "react";
import { BackupNotice } from "@/features/backup/client/backup-notice";
import { displayTitle } from "@/features/essays/shared/essays";
import { weekBounds, type HomeSummary, type HomeWeek, type HomeWorld } from "@/features/home/shared/summary";
import { useSettings } from "@/features/settings/client/settings-context";
import { AddBook } from "@/features/library/client/add-book";
import { Globe, Portrait, worldPath } from "@/features/worlds/client/art";
import { useArrivingArt } from "@/features/worlds/client/settling";
import { shownName } from "@/features/worlds/shared/worlds";
import { Button } from "@/ui/controls";
import { Icon, type IconName } from "@/ui/icon";
import { Loaded } from "@/ui/loaded";
import { ActionMenu } from "@/ui/menu";
import { PageHeader } from "@/features/help/client/page-header";
import { useResource } from "@/ui/use-resource";
import { iconFor } from "./destinations";
import { Tour } from "./tour";

export function Home() {
  const { settings } = useSettings();
  const heading = useRef<HTMLHeadingElement>(null);
  const toured = useRef(!settings.welcomed);
  useEffect(() => {
    // The button that finished the tour is gone, so continue from the new page's heading.
    if (toured.current && settings.welcomed) heading.current?.focus();
  }, [settings.welcomed]);
  if (!settings.welcomed) return <Tour />;
  return <Overview headingRef={heading} />;
}

const plural = (total: number, one: string, many = `${one}s`) => `${total} ${total === 1 ? one : many}`;

const SHORTCUTS: { href: string; label: string; icon: IconName }[] = [
  { href: "/library", label: "Library", icon: iconFor("/library") },
  { href: "/essays", label: "Essays", icon: iconFor("/essays") },
  { href: "/example", label: "Guided example", icon: "book" },
  { href: "/welcome", label: "Take the tour again", icon: "help" },
];

function Overview({ headingRef }: { headingRef: Ref<HTMLHeadingElement> }) {
  // Weeks begin on this device's Monday, so the chart matches the reader's own calendar.
  const [weeks] = useState(() =>
    weekBounds(new Date())
      .map((bound) => bound.toISOString())
      .join(","),
  );
  const resource = useResource<HomeSummary>(`/home?weeks=${encodeURIComponent(weeks)}`);
  const { data, reload } = resource;
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  useArrivingArt(
    [...(data?.worlds ?? []), data?.latest?.world]
      .filter((world) => world && !world.recipe)
      .map((world) => world!.bookId)
      .join(),
    reload,
  );
  return (
    <div className="stack home">
      <PageHeader
        title="Make something of what you read."
        icon={iconFor("/")}
        help="home"
        headingRef={headingRef}
        actions={
          <>
            <Link className="button" href="/essays?tab=prompt">
              <Icon name="prompt" />
              New prompt
            </Link>
            <Link className="button" href="/notes/import">
              <Icon name="paste" />
              Import notes
            </Link>
            <ActionMenu
              label="New: essay, library entry or Note"
              kind="primary"
              icon="plus"
              text="New"
              items={[
                { label: "Essay", icon: "essay", onSelect: () => router.push("/essays/new") },
                { label: "Library entry", icon: "library", onSelect: () => setAdding(true) },
                { label: "Note", icon: "quote", onSelect: () => router.push("/notes/new") },
              ]}
            />
          </>
        }
      />
      <BackupNotice />
      <Loaded resource={resource} what="your library">
        {(summary) => <Summary summary={summary} onAddBook={() => setAdding(true)} />}
      </Loaded>
      <AddBook open={adding} onClose={() => setAdding(false)} />
      <nav aria-label="Shortcuts" className="home-shortcuts">
        {SHORTCUTS.map(({ href, label, icon }) => (
          <Link key={href} className="chip" href={href}>
            <Icon name={icon} />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

function Summary({ summary, onAddBook }: { summary: HomeSummary; onAddBook: () => void }) {
  const { counts, latest, worlds, journal, weeks } = summary;
  const isEmpty = !counts.books && !counts.notes && !counts.essays;
  return (
    <>
      <div className="home-top">
        {latest && <Latest essay={latest} />}
        <ul className="home-counts" aria-label="Your library">
          <li>
            {counts.books ? (
              <Count total={counts.books} noun="in your library" />
            ) : (
              <Button onClick={onAddBook}>Add your first work</Button>
            )}
          </li>
          <li>
            {counts.notes ? (
              <Count total={counts.notes} noun={counts.notes === 1 ? "Note" : "Notes"} />
            ) : (
              <span>
                <Link href="/notes/new">Save your first Note</Link> or{" "}
                <Link href="/notes/import">import some</Link>
              </span>
            )}
          </li>
          <li>
            {counts.essays ? (
              <Count total={counts.essays} noun={counts.essays === 1 ? "essay" : "essays"} />
            ) : (
              <Link href="/essays/new">Start an essay</Link>
            )}
          </li>
          <li>
            {counts.fauna ? (
              <Count total={counts.fauna} noun="Fauna found" />
            ) : (
              <span className="quiet">No Fauna yet</span>
            )}
          </li>
        </ul>
      </div>
      {!isEmpty && (
        <>
          <div className="home-cards">
            <RecentWorlds worlds={worlds} />
            <Journal journal={journal} />
          </div>
          <Activity weeks={weeks} />
        </>
      )}
    </>
  );
}

/** The number leads, so the item reads as one phrase such as "3 Notes". */
function Count({ total, noun }: { total: number; noun: string }) {
  return (
    <>
      <strong className="home-count">{total}</strong> <span>{noun}</span>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = `home-${title.toLowerCase().replaceAll(/\W+/g, "-")}`;
  return (
    <section className="panel stack-tight home-card" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}

function Thumbnail({ world }: { world: HomeWorld }) {
  const { recipe, stage, moons, influence } = world;
  return (
    <span className="sky home-globe">
      <Globe recipe={recipe} stage={stage} moons={moons} influence={influence} />
    </span>
  );
}

function Latest({ essay }: { essay: NonNullable<HomeSummary["latest"]> }) {
  return (
    <Section title="Continue writing">
      <Link className="home-latest" href={`/essays/${essay.id}`}>
        {essay.world && <Thumbnail world={essay.world} />}
        <span className="stack-tight">
          <span className="serif home-latest-title">{displayTitle(essay.title)}</span>
          <span className="small quiet">
            {plural(essay.wordCount, "word")}
            {essay.world && ` · ${essay.world.title}`}
          </span>
        </span>
      </Link>
    </Section>
  );
}

function RecentWorlds({ worlds }: { worlds: HomeWorld[] }) {
  return (
    <Section title="Recent worlds">
      {worlds.length ? (
        <ul className="home-worlds">
          {worlds.map((world) => (
            <li key={world.bookId}>
              <Link className="world-link" href={worldPath(world.bookId)}>
                <Thumbnail world={world} />
                <span className="small">{world.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="quiet">Your first world appears when you add something to your library.</p>
      )}
      <Link href="/library">Open the library</Link>
    </Section>
  );
}

function Journal({ journal: { fauna, waiting, newest } }: { journal: HomeSummary["journal"] }) {
  return (
    <Section title="Field Journal">
      <p>
        {fauna ? `${fauna} Fauna found` : "No Fauna found yet"}
        {waiting > 0 && <span className="quiet">{` · ${waiting} waiting in your drafts`}</span>}
      </p>
      {fauna + waiting > 0 && (
        <progress
          className="home-progress"
          value={fauna}
          max={fauna + waiting}
          aria-label={`${fauna} of ${fauna + waiting} Fauna found`}
        />
      )}
      {newest ? (
        <p className="home-newest">
          <span className="sky">
            <Portrait specimen={newest} />
          </span>
          <span className="small">
            Newest: <strong>{shownName(newest)}</strong>
            {newest.book && ` from ${newest.book.title}`}
          </span>
        </p>
      ) : (
        <p className="small quiet">Write an essay to meet your first Fauna.</p>
      )}
      <Link href="/journal">Open the Field Journal</Link>
    </Section>
  );
}

const weekOf = (week: HomeWeek) =>
  new Date(week.start).toLocaleDateString(undefined, { dateStyle: "medium" });

/** Bars for the eye, and a table with the same numbers for screen readers. */
function Activity({ weeks }: { weeks: HomeWeek[] }) {
  const tallest = Math.max(1, ...weeks.map((week) => week.notes + week.essays));
  return (
    <Section title="Your last 8 weeks">
      <p className="small quiet home-legend" aria-hidden="true">
        <span className="home-key" data-kind="notes" />
        <span>Notes</span>
        <span className="home-key" data-kind="essays" />
        <span>Essays started</span>
      </p>
      <ol className="home-bars" aria-hidden="true">
        {weeks.map((week, index) => (
          <li key={week.start}>
            <span className="home-bar">
              <span data-kind="notes" style={{ blockSize: `${(week.notes / tallest) * 100}%` }} />
              <span data-kind="essays" style={{ blockSize: `${(week.essays / tallest) * 100}%` }} />
            </span>
            <span className="small quiet">{index === weeks.length - 1 ? "This week" : ""}</span>
          </li>
        ))}
      </ol>
      <table className="visually-hidden">
        <caption>Notes and essays started each week</caption>
        <thead>
          <tr>
            <th scope="col">Week of</th>
            <th scope="col">Notes</th>
            <th scope="col">Essays</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week.start}>
              <th scope="row">{weekOf(week)}</th>
              <td>{week.notes}</td>
              <td>{week.essays}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}
