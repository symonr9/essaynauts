"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useId, useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import { displayTitle } from "@/features/essays/shared/essays";
import { shownDay } from "@/features/library/shared/dates";
import type { DiscoveryPage } from "@/features/library/shared/library";
import { Field } from "@/ui/controls";
import { FilterBar } from "@/ui/filter-bar";
import { SearchBox } from "@/ui/search-box";
import { Icon, type IconName } from "@/ui/icon";
import { IconLink } from "@/ui/icon-link";
import { PageHeader } from "@/features/help/client/page-header";
import { Paged } from "@/ui/paged";
import { type Direction, IconSwitch, type SortOption, SortMenu, type SwitchOption } from "@/ui/switch";
import { leaveFor, useKept } from "@/ui/use-kept";
import { useResource } from "@/ui/use-resource";
import { TIER_LABEL } from "../shared/random";
import {
  bookName,
  JOURNAL_KINDS,
  JOURNAL_SORTS,
  JOURNAL_VIEWS,
  type JournalEntry,
  type JournalKind,
  type JournalPage,
  type JournalSort,
  type JournalView,
  OBSERVATION_EXCERPT,
  shownName,
  type Specimen,
  type WaitingFauna,
} from "../shared/worlds";
import { type Wonder, WONDER_LABEL, type WonderPage } from "../shared/wonders";
import { Portrait, Unshaped, WonderArt } from "./art";
import { Settling } from "./settling";
import { JOURNAL_ORDER } from "./specimen-page";

interface Filters {
  q: string;
  book: string;
  /** Days as the reader's calendar shows them. Both are included. */
  since: string;
  until: string;
  /** Changed by the switches, which show their choice at once. */
  kind: JournalKind;
  sort: JournalSort;
  dir: Direction;
}
const START: Filters = { q: "", book: "", since: "", until: "", kind: "both", sort: "found", dir: "desc" };
/** The fields behind Filters. The search and the switches are counted apart. */
const HIDDEN = ["book", "since", "until"] as const;
/** World tabs at the edge of the journal. The Home filter reaches the rest. */
const TABS = 6;

const withIcons = <Value extends string>(
  options: readonly { value: Value; label: string }[],
  icons: Record<Value, IconName>,
): SwitchOption<Value>[] => options.map((option) => ({ ...option, icon: icons[option.value] }));
const KINDS = withIcons(JOURNAL_KINDS, { both: "journal", fauna: "fauna", flora: "flora", wonders: "star" });
const SORTS: SortOption<JournalSort>[] = withIcons(JOURNAL_SORTS, {
  found: "clock",
  name: "a-z",
  book: "book",
}).map((option) => ({ ...option, by: option.value === "found" ? "date" : "name" }));
const VIEWS = withIcons(JOURNAL_VIEWS, { journal: "journal-book", grid: "grid", list: "rows" });

/** The moment a day begins on this device, some days later. */
function startOf(day: string, later = 0): string {
  const at = new Date(`${day}T00:00`);
  if (Number.isNaN(at.getTime())) return "";
  at.setDate(at.getDate() + later);
  return at.toISOString();
}

type Home = { id: string; title: string };

export function JournalPageView() {
  const [view, setView] = useKept<JournalView>("journal:view", "journal");
  const [shown, setShown] = useKept<Filters>("journal:shown", START);
  const [filters, setFilters] = useState(shown);
  const change = (next: Partial<Filters>) => setFilters((current) => ({ ...current, ...next }));
  /** Apply a choice at once, keeping any typing that has not been searched yet. */
  const show = (next: Partial<Filters>) => {
    setShown({ ...shown, ...next });
    change(next);
  };
  const active = HIDDEN.filter((key) => shown[key]).length;
  const filtered = active > 0 || shown.q !== "";
  /** Showing one kind can empty the page too, and then the journal is not new, only narrowed. */
  const narrowed = filtered || shown.kind !== "both";
  const clear = () => {
    const kept = { ...START, kind: shown.kind, sort: shown.sort, dir: shown.dir };
    setFilters(kept);
    setShown(kept);
  };
  const { data, reload } = useResource<{ homes: Home[] }>("/homes");
  const homes = data?.homes ?? [];
  const asked = {
    ...shown,
    kind: shown.kind === "both" ? "" : shown.kind,
    since: startOf(shown.since),
    until: startOf(shown.until, 1),
  };
  const query = new URLSearchParams(Object.entries(asked).filter(([, value]) => value));
  return (
    <>
      <PageHeader
        title="Field Journal"
        icon={iconFor("/journal")}
        help="journal"
        actions={<IconLink icon="library" label="Open your library" href="/library" />}
        lead="Everything you have found, with your own observations of plants and creatures."
        tools={
          <FilterBar
            label="Find discoveries"
            keep="journal"
            active={active}
            onSubmit={() => setShown({ ...filters, kind: shown.kind, sort: shown.sort, dir: shown.dir })}
            onClear={filtered ? clear : undefined}
            search={
              <SearchBox
                label="Search by name, title or observation"
                value={filters.q}
                onChange={(q) => change({ q })}
              />
            }
            end={
              <>
                <IconSwitch
                  label="Show"
                  value={shown.kind}
                  options={KINDS}
                  onChange={(kind) => show({ kind })}
                />
                <SortMenu
                  value={shown.sort}
                  dir={shown.dir}
                  options={SORTS}
                  onChange={(sort, dir) => show({ sort, dir })}
                />
                <IconSwitch label="View" value={view} options={VIEWS} onChange={setView} />
              </>
            }
          >
            <Field label="Home">
              {(control) => (
                <select
                  {...control}
                  value={filters.book}
                  onChange={(event) => change({ book: event.target.value })}
                >
                  <option value="">Anywhere</option>
                  <option value="none">No source</option>
                  {homes.map(({ id, title }) => (
                    <option key={id} value={id}>
                      {title}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Found from">
              {(control) => (
                <input
                  {...control}
                  type="date"
                  value={filters.since}
                  onChange={(event) => change({ since: event.target.value })}
                />
              )}
            </Field>
            <Field label="Found until">
              {(control) => (
                <input
                  {...control}
                  type="date"
                  value={filters.until}
                  onChange={(event) => change({ until: event.target.value })}
                />
              )}
            </Field>
          </FilterBar>
        }
      />
      <Settling>
        <OnShow run={reload} />
        <div className="journal" data-view={view}>
          <WorldTabs homes={homes} book={shown.book} onChoose={(book) => show({ book })} />
          <div className="journal-desk">
            {shown.kind !== "wonders" && (
              <Paged<JournalPage> main path={`/journal?${query}`} what="discoveries" one="discovery">
                {(page) => (
                  <Spread page={page} kind={shown.kind} view={view} filtered={narrowed} ribbon={<Ribbon />} />
                )}
              </Paged>
            )}
            {(shown.kind === "wonders" || shown.kind === "both") && (
              <Paged<WonderPage>
                main
                path={`/wonders?${query}`}
                what="artifacts and events"
                one="artifact or event"
              >
                {(page) => <Wonders page={page} view={view} filtered={filtered} />}
              </Paged>
            )}
          </div>
        </div>
      </Settling>
    </>
  );
}

/** Designs may have just given more books their first resident. */
function OnShow({ run }: { run: () => Promise<void> }) {
  useEffect(() => void run(), [run]);
  return null;
}

/** Ribbon tabs that jump to one world. The Home filter holds every world past the first few. */
function WorldTabs({
  homes,
  book,
  onChoose,
}: {
  homes: Home[];
  book: string;
  onChoose: (book: string) => void;
}) {
  if (!homes.length) return null;
  const tabs = homes.slice(0, TABS);
  const chosen = homes.find(({ id }) => id === book);
  if (chosen && !tabs.includes(chosen)) tabs.push(chosen);
  const tab = (id: string, title: string) => (
    <button
      key={id || "all"}
      type="button"
      className="journal-tab"
      aria-pressed={book === id}
      data-tip={title}
      onClick={() => onChoose(id)}
    >
      <span>{title}</span>
    </button>
  );
  return (
    <div className="journal-tabs" role="group" aria-label="Jump to a world">
      {tab("", "All worlds")}
      {tabs.map(({ id, title }) => tab(id, title))}
    </div>
  );
}

/** A bookmark to discoveries from an import. Their worlds stay unseen until the reader opens them. */
function Ribbon() {
  const { data } = useResource<DiscoveryPage>("/discoveries");
  if (!data || !(data.planets + data.flora)) return null;
  return (
    <Link className="journal-ribbon" href="/library/discoveries">
      <Icon name="new" />
      New discoveries from your import
    </Link>
  );
}

interface SpreadProps {
  page: JournalPage;
  kind: JournalKind;
  view: JournalView;
  filtered: boolean;
  ribbon: ReactNode;
}

/** Fauna and Flora on facing pages. Each view shows these sections in this order. */
function Spread({ page: { specimens, waiting, total }, kind, view, filtered, ribbon }: SpreadProps) {
  if (!specimens.length && !waiting.length) {
    return filtered ? (
      <p className="empty quiet">
        No plants or creatures match. Show Everything, change the search or choose Clear filters.
      </p>
    ) : (
      <div className="journal-book" data-pages="1">
        {ribbon}
        <div className="journal-leaf journal-invite">
          <p className="serif">Your first plant or creature is still out there.</p>
          <p>
            Start something in your library to find your first plant. Reach the minimum length in an essay,
            then choose Unlock Fauna to find its creature.
          </p>
          <p>
            <Link className="button" href="/library">
              <Icon name="library" />
              Open your library
            </Link>
          </p>
        </div>
      </div>
    );
  }
  // A section that is empty on every page says where its finds come from. On one page of many it simply stays away.
  const whole = !filtered && total === specimens.length;
  const all: SectionProps[] = [
    {
      title: "Fauna",
      entries: specimens.filter((one) => one.kind === "fauna"),
      waiting,
      empty: "No Fauna yet. Reach the minimum length in an essay, then choose Unlock Fauna.",
    },
    {
      title: "Flora",
      entries: specimens.filter((one) => one.kind === "flora"),
      waiting: [],
      empty: "No Flora yet. Start something in your library to find its first plant.",
    },
  ];
  const sections = all.filter(
    (section) =>
      kind !== (section.title === "Fauna" ? "flora" : "fauna") &&
      (whole || section.entries.length || section.waiting.length),
  );
  return (
    <div className="journal-book" data-pages={sections.length}>
      <Order ids={sections.flatMap(({ entries }) => entries.map(({ id }) => id))} />
      {ribbon}
      {sections.map((section) => (
        <Section key={section.title} {...section} view={view} />
      ))}
    </div>
  );
}

/** Left for the window of one discovery, which steps through them in this order. */
function Order({ ids }: { ids: string[] }) {
  useEffect(() => leaveFor(JOURNAL_ORDER, ids));
  return null;
}

interface SectionProps {
  title: "Fauna" | "Flora";
  entries: JournalEntry[];
  waiting: WaitingFauna[];
  /** Says where its finds come from while the section has none. */
  empty: string;
}

function Section({ title, entries, waiting, empty, view }: SectionProps & { view: JournalView }) {
  const id = useId();
  return (
    <section className="journal-leaf" aria-labelledby={id}>
      <h2 id={id} className="journal-heading">
        {title}
      </h2>
      {entries.length || waiting.length ? (
        <ul className="journal-entries">
          {entries.map((entry) => (
            <Entry key={entry.id} entry={entry} view={view} />
          ))}
          {waiting.map((one) => (
            <Awaited key={one.essay.id} waiting={one} />
          ))}
        </ul>
      ) : (
        <p className="quiet">{empty}</p>
      )}
    </section>
  );
}

/** A pressed specimen: its portrait, its name, what the reader noticed and where it lives. */
function Entry({ entry, view }: { entry: JournalEntry; view: JournalView }) {
  const { observation, nickname, name, tier, kind, foundAt } = entry;
  const excerpt =
    observation.length > OBSERVATION_EXCERPT
      ? `${observation.slice(0, OBSERVATION_EXCERPT).trimEnd()}…`
      : observation;
  return (
    <li className="specimen-card journal-entry">
      <span className="sky journal-frame">
        <Portrait specimen={entry} size={view === "grid" ? "medium" : "small"} />
      </span>
      <div className="journal-text">
        <p className="journal-name serif">
          <Link href={`/journal/${entry.id}`}>{shownName(entry)}</Link>
        </p>
        {nickname && <p className="small quiet">{name}</p>}
        <p className={excerpt ? "journal-observation" : "journal-observation quiet"}>
          {excerpt || "No observation yet"}
        </p>
        <p className="small quiet">
          {TIER_LABEL[tier]} {KIND_LABEL[kind]} · {bookName(entry)} · found {shownDay(foundAt)}
        </p>
      </div>
    </li>
  );
}

/** Artifacts and celestial events, on a leaf of their own because none of them lives on a world. */
function Wonders({ page, view, filtered }: { page: WonderPage; view: JournalView; filtered: boolean }) {
  const id = useId();
  return (
    <div className="journal-book" data-pages="1">
      <section className="journal-leaf" aria-labelledby={id}>
        <h2 id={id} className="journal-heading">
          Artifacts and celestial events
        </h2>
        {page.wonders.length ? (
          <ul className="journal-entries">
            {page.wonders.map((wonder) => (
              <WonderEntry key={wonder.id} wonder={wonder} view={view} />
            ))}
          </ul>
        ) : (
          <p className="quiet">
            {filtered
              ? "No artifacts or events match."
              : "None yet. Save a reflection that uses a Quote to find an artifact. Complete an essay about two works to see a celestial event."}
          </p>
        )}
      </section>
    </div>
  );
}

function WonderEntry({ wonder, view }: { wonder: Wonder; view: JournalView }) {
  const { name, kind, books, recipe, essay, foundAt } = wonder;
  return (
    <li className="specimen-card journal-entry">
      <span className="sky journal-frame">
        <WonderArt recipe={recipe} size={view === "grid" ? "medium" : "small"} />
      </span>
      <div className="journal-text">
        <p className="journal-name serif">{name}</p>
        <p>{recipe?.about ?? "Its picture cannot be shown."}</p>
        <p className="small quiet">
          {WONDER_LABEL[kind]} · {books.map(bookName).join(" and ")} · found {shownDay(foundAt)}
          {essay && (
            <>
              {" · "}
              <Link href={`/essays/${essay.id}`}>{displayTitle(essay.title)}</Link>
            </>
          )}
        </p>
      </div>
    </li>
  );
}

/** A place kept for the creature a draft has yet to earn. */
function Awaited({ waiting: { essay } }: { waiting: WaitingFauna }) {
  return (
    <li className="journal-locked">
      <span className="sky journal-frame">
        <Unshaped />
      </span>
      <div className="journal-text">
        <p className="journal-name serif">
          <Icon name="lock" />
          Not found yet
        </p>
        <p className="small">
          Keep writing <Link href={`/essays/${essay.id}`}>{displayTitle(essay.title)}</Link> to meet it
        </p>
      </div>
    </li>
  );
}

export const KIND_LABEL: Record<Specimen["kind"], string> = { flora: "Flora", fauna: "Fauna" };

/** Who lives on one world, as small entries like the Field Journal's, to take in at a glance. */
export function SpecimenList({ specimens }: { specimens: Specimen[] }) {
  return (
    <ul className="resident-entries">
      {specimens.map((specimen) => (
        <ResidentEntry key={specimen.id} specimen={specimen} />
      ))}
    </ul>
  );
}

function ResidentEntry({ specimen }: { specimen: Specimen }) {
  return (
    <li className="card resident-entry">
      <span className="sky journal-frame">
        <Portrait specimen={specimen} size="small" />
      </span>
      <div className="journal-text">
        <p className="journal-name serif">
          <Link href={`/journal/${specimen.id}`}>{shownName(specimen)}</Link>
        </p>
        {specimen.nickname && <p className="small quiet">{specimen.name}</p>}
        <p className="small quiet">
          {TIER_LABEL[specimen.tier]} {KIND_LABEL[specimen.kind]}
        </p>
      </div>
    </li>
  );
}
