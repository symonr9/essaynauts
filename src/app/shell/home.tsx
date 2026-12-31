"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, type Ref, useEffect, useRef, useState } from "react";
import { BackupNotice } from "@/features/backup/client/backup-notice";
import { displayTitle } from "@/features/essays/shared/essays";
import {
  weekBounds,
  type HomeReading,
  type HomeSummary,
  type HomeWeek,
} from "@/features/home/shared/summary";
import { useSettings } from "@/features/settings/client/settings-context";
import { AddBook } from "@/features/library/client/add-book";
import { BookCover } from "@/features/library/client/cover";
import { type ReadingChange, ReadingDialog } from "@/features/library/client/reading-dialog";
import { LIBRARY_START } from "@/features/library/shared/filters";
import { aboutLine, iconOfKind } from "@/features/notes/client/note-card";
import { ImportsWaiting } from "@/features/note-import/client/in-progress";
import { kindLabel, type NotePage } from "@/features/notes/shared/notes";
import { kindName, wordsFor } from "@/features/library/shared/media";
import { shownDay } from "@/features/library/shared/dates";
import { PlanetArt, planetPath, Portrait } from "@/features/worlds/client/art";
import { useArrivingArt } from "@/features/worlds/client/settling";
import { LogLine } from "@/features/worlds/client/planet-log";
import { planetNews } from "@/features/worlds/client/living";
import type { PlanetNews } from "@/features/worlds/shared/planet-life";
import type { Planet } from "@/features/worlds/shared/planets";
import { shownName, type Specimen } from "@/features/worlds/shared/worlds";
import { Button, Notice } from "@/ui/controls";
import { Icon, type IconName } from "@/ui/icon";
import { IconLink } from "@/ui/icon-link";
import { Loaded } from "@/ui/loaded";
import { ActionMenu } from "@/ui/menu";
import { PageHeader } from "@/features/help/client/page-header";
import { rescueFocus } from "@/ui/rescue-focus";
import { leaveFor } from "@/ui/use-kept";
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
    [...(data?.planets ?? []), ...(data?.journal.newest ?? []), data?.latest?.creature]
      .flatMap((one) => (one && !one.recipe ? [one.id] : []))
      .join(),
    reload,
  );
  return (
    <div className="stack home">
      <PageHeader
        title="Welcome back. What’s on your mind?"
        icon={iconFor("/")}
        help="home"
        headingRef={headingRef}
        actions={
          <ActionMenu
            label="Create something new"
            kind="primary"
            icon="plus"
            text="New"
            items={[
              { label: "Essay", icon: "essay", onSelect: () => router.push("/essays/new") },
              { label: "Library entry", icon: "library", onSelect: () => setAdding(true) },
              { label: "Note", icon: "quote", keys: "Alt+N", onSelect: () => router.push("/notes/new") },
              {
                label: "New prompt",
                icon: "prompt",
                onSelect: () => router.push("/essays?tab=prompt"),
                divided: true,
              },
              { label: "Import notes", icon: "paste", onSelect: () => router.push("/import/notes") },
            ]}
          />
        }
      />
      <BackupNotice />
      <ImportsWaiting />
      <Loaded resource={resource} what="your library">
        {(summary) => <Summary summary={summary} reload={reload} onAddBook={() => setAdding(true)} />}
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

interface SummaryProps {
  summary: HomeSummary;
  reload: () => Promise<void>;
  onAddBook: () => void;
}

function Summary({ summary, reload, onAddBook }: SummaryProps) {
  const { counts, latest, planets, journal, weeks } = summary;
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
              <Button onClick={onAddBook}>Add your first book, movie or show</Button>
            )}
          </li>
          <li>
            {counts.notes ? (
              <Count total={counts.notes} noun={counts.notes === 1 ? "note" : "notes"} />
            ) : (
              <span>
                <Link href="/notes/new">Save your first note</Link> or{" "}
                <Link href="/import/notes">import some</Link>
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
            <ReadingNow reading={summary.reading} reload={reload} />
            <RecentNotes />
          </div>
          <div className="home-cards">
            <RecentPlanets planets={planets} />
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

interface SectionProps {
  title: string;
  /** Leads to the page with the rest. */
  more?: { href: string; label: string };
  children: ReactNode;
}

function Section({ title, more, children }: SectionProps) {
  const id = `home-${title.toLowerCase().replaceAll(/\W+/g, "-")}`;
  return (
    <section className="panel stack-tight home-card" aria-labelledby={id}>
      <div className="card-head">
        <h2 id={id}>{title}</h2>
        {more && <IconLink icon="next" {...more} />}
      </div>
      {children}
    </section>
  );
}

function Latest({ essay }: { essay: NonNullable<HomeSummary["latest"]> }) {
  const { creature, planet } = essay;
  return (
    <Section title="Continue writing">
      <Link className="home-latest" href={`/essays/${essay.id}`}>
        {(creature || planet) && (
          <span className="sky home-latest-art">
            {creature && <Portrait specimen={creature} />}
            {planet && <PlanetArt planet={planet} />}
          </span>
        )}
        <span className="stack-tight">
          <span className="serif home-latest-title">{displayTitle(essay.title)}</span>
          <span className="small quiet">
            {plural(essay.wordCount, "word")}
            {creature && ` · ${shownName(creature)}`}
            {creature && planet && ` on ${planet.name}`}
          </span>
        </span>
      </Link>
    </Section>
  );
}

/** One kind of work names itself, such as "Watching now". A mix is only in progress. */
function headingFor(books: HomeReading[]): string {
  const said = new Set(books.map(({ medium }) => wordsFor(medium).status.reading));
  const [only] = said;
  return said.size === 1 && only !== "In progress" ? `${only} now` : "In progress";
}

/** What the reader is in the middle of, with the few things they come back to do. */
function ReadingNow({ reading, reload }: { reading: HomeSummary["reading"]; reload: () => Promise<void> }) {
  const [change, setChange] = useState<ReadingChange | null>(null);
  const [notice, setNotice] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const { total, books } = reading;
  return (
    <>
      <Section title={headingFor(books)}>
        <Notice>{notice}</Notice>
        {books.length > 0 ? (
          <ul ref={list} tabIndex={-1} className="home-reading focus-target">
            {books.map(({ id, title, author, medium, form, cover, coverCrop }) => {
              const words = wordsFor(medium);
              const isMixed = medium !== "book";
              return (
                <li key={id}>
                  <Link className="home-reading-work" href={`/library/${id}`}>
                    <BookCover id={id} cover={cover} crop={coverCrop} medium={medium} size="tiny" />
                    <span>
                      <span className="serif">{title}</span>
                      <span className="small quiet">
                        {[isMixed && kindName(medium, form), author].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </Link>
                  <div className="home-reading-actions" role="group" aria-label={title}>
                    <IconLink
                      icon="quote"
                      label={`Save a quote from ${title}`}
                      href={`/notes/new?kind=quote&book=${id}`}
                    />
                    <IconLink
                      icon="thought"
                      label={`Add a note about ${title}`}
                      href={`/notes/new?kind=thought&book=${id}`}
                    />
                    <Button
                      icon="status-finished"
                      iconOnly={`Mark ${title} ${words.status.finished.toLowerCase()}`}
                      onClick={() => {
                        setNotice("");
                        setChange({ id, title, isFinishing: true });
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="quiet">Books, movies and games you’ve started will show up here.</p>
        )}
        {total > books.length && (
          <Link href="/library" onClick={() => leaveFor("library", { ...LIBRARY_START, status: "reading" })}>
            See all {total}
          </Link>
        )}
      </Section>
      <ReadingDialog
        change={change}
        onClose={() => setChange(null)}
        onSaved={setNotice}
        onListed={() => rescueFocus(() => list.current ?? document.querySelector<HTMLElement>("h1"))}
        reload={reload}
      />
    </>
  );
}

/** The newest Notes, one press away. They come from the Notes list, because Home's summary holds no written words. */
const RECENT_NOTES = 4;

function RecentNotes() {
  const resource = useResource<NotePage>(`/notes?sort=added&limit=${RECENT_NOTES}`);
  return (
    <Section title="Recent notes" more={{ href: "/notes", label: "Open your notes" }}>
      <Loaded resource={resource} what="your notes">
        {({ notes }) =>
          notes.length ? (
            <ul className="home-reading">
              {notes.map((note) => (
                <li key={note.id}>
                  <Link className="home-reading-work home-note" href={`/notes/${note.id}`}>
                    <Icon name={iconOfKind(note.kind)} />
                    <span>
                      <span className="visually-hidden">{kindLabel(note.kind)}: </span>
                      <span className={note.kind === "quote" ? "serif home-words" : "home-words"}>
                        {note.kind === "link" ? note.url : note.text}
                      </span>
                      <span className="small quiet home-about">{aboutLine(note)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="quiet">Your latest notes will show up here.</p>
          )
        }
      </Loaded>
    </Section>
  );
}

function RecentPlanets({ planets }: { planets: Planet[] }) {
  return (
    <Section title="Newest planets" more={{ href: "/planets", label: "Open your planets" }}>
      {planets.length ? (
        <ul className="home-worlds">
          {planets.map((planet) => (
            <li key={planet.id}>
              <Link className="world-link" href={planetPath(planet.id)}>
                <span className="sky home-globe">
                  <PlanetArt planet={planet} />
                </span>
                <span className="small">{planet.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="quiet">Add something to your library to find your first planet.</p>
      )}
      {planets.length > 0 && <PlanetNewsLine />}
    </Section>
  );
}

/** The latest big moment on any planet, or nothing. */
function PlanetNewsLine() {
  const [news, setNews] = useState<PlanetNews | null>(null);
  useEffect(() => {
    let isHere = true;
    planetNews()
      .then((reply) => isHere && setNews(reply.news))
      .catch(() => {});
    return () => void (isHere = false);
  }, []);
  return (
    news && (
      <p className="home-news">
        <span>
          <LogLine parts={news.parts} />
        </span>
        <span className="small quiet">
          <Link href={planetPath(news.planet.id)}>{news.planet.name}</Link> · {shownDay(news.at)}
        </span>
      </p>
    )
  );
}

function Journal({ journal: { fauna, waiting, newest } }: { journal: HomeSummary["journal"] }) {
  return (
    <Section title="Field Journal" more={{ href: "/journal", label: "Open the Field Journal" }}>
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
      {newest.length ? (
        <ul className="home-worlds" aria-label="Newest finds">
          {newest.map((find) => (
            <Newest key={find.id} find={find} />
          ))}
        </ul>
      ) : (
        <p className="small quiet">Save a note to plant your first seed.</p>
      )}
    </Section>
  );
}

const Newest = ({ find }: { find: Specimen }) => (
  <li>
    <Link className="world-link" href={`/journal/${find.id}`}>
      <span className="sky home-globe">
        <Portrait specimen={find} />
      </span>
      <span className="small">{shownName(find)}</span>
    </Link>
  </li>
);

const weekOf = (week: HomeWeek) => shownDay(week.start);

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
      {/* A table ignores the size that hides it, so a box around it is hidden instead. */}
      <div className="visually-hidden">
        <table>
          <caption>Notes and essays you started each week</caption>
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
      </div>
    </Section>
  );
}
