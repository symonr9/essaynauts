"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useId, useRef, useState, useLayoutEffect } from "react";
import { iconFor } from "@/app/shell/destinations";
import { displayTitle } from "@/features/essays/shared/essays";
import { shownDay } from "@/features/library/shared/dates";
import type { DiscoveryPage } from "@/features/library/shared/library";
import { Button, Field } from "@/ui/controls";
import { FilterBar } from "@/ui/filter-bar";
import { SearchBox } from "@/ui/search-box";
import { Icon, type IconName } from "@/ui/icon";
import { IconLink } from "@/ui/icon-link";
import { PageHeader } from "@/features/help/client/page-header";
import { Loaded } from "@/ui/loaded";
import { useIsCovered } from "@/ui/page-address";
import { PageNumbers } from "@/ui/page-numbers";
import { InPageTop } from "@/ui/page-top";
import { rescueFocus, SLOW_LIST } from "@/ui/rescue-focus";
import { IconSwitch, type SortOption, SortMenu, type SwitchOption } from "@/ui/switch";
import { keptAt, leaveFor } from "@/ui/use-kept";
import { useResource } from "@/ui/use-resource";
import { TIER_LABEL } from "../shared/random";
import {
  bookName,
  JOURNAL_KINDS,
  JOURNAL_SORTS,
  JOURNAL_VIEWS,
  type JournalEntry,
  KIND_LABEL,
  type JournalKind,
  type JournalSort,
  type JournalSpread,
  type JournalView,
  OBSERVATION_EXCERPT,
  shownName,
  type Specimen,
  type WaitingFauna,
} from "../shared/worlds";
import { type Wonder, WONDER_LABEL } from "../shared/wonders";
import { Portrait, Unshaped, WonderArt } from "./art";
import { Settling } from "./settling";
import { FavoriteButton } from "./favorite";
import {
  JOURNAL_STEPS,
  type JournalPlace,
  type JournalSteps,
  markSeen,
  START,
  takeSteps,
  useJournalPlace,
} from "./journal-place";

type Filters = Pick<JournalPlace, "q" | "book" | "since" | "until" | "tier" | "unwritten">;
const filtersOf = ({ q, book, since, until, tier, unwritten }: JournalPlace): Filters => ({
  ...{ q, book, since, until, tier, unwritten },
});
/** The fields behind Filters. The search and the switches are counted apart. */
const HIDDEN = ["book", "since", "until", "tier", "unwritten"] as const;
/** World tabs at the edge of the journal. The Home filter reaches the rest. */
const TABS = 6;

const withIcons = <Value extends string>(
  options: readonly { value: Value; label: string }[],
  icons: Record<Value, IconName>,
): SwitchOption<Value>[] => options.map((option) => ({ ...option, icon: icons[option.value] }));
const KINDS = withIcons(JOURNAL_KINDS, { both: "all", fauna: "fauna", flora: "flora", wonders: "star" });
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
  /** What the reader has entered and not applied. Without it the fields say what is shown. */
  const [entered, setEntered] = useState<Partial<Filters>>({});
  const [shown, show] = useJournalPlace(() => setEntered({}));
  const filters = { ...filtersOf(shown), ...entered };
  const change = (next: Partial<Filters>) => setEntered((current) => ({ ...current, ...next }));
  const active = HIDDEN.filter((key) => shown[key]).length;
  const filtered = active > 0 || shown.q !== "" || shown.favorite !== "";
  const clear = () => {
    setEntered({});
    show({ ...filtersOf(START), favorite: "" });
  };
  const { data, reload } = useResource<{ homes: Home[] }>("/homes");
  const homes = data?.homes ?? [];
  const { book, favorite, kind, sort, dir, view } = shown;
  const asked = {
    ...shown,
    // The list is the same in every view and on every page.
    ...{ view: "", page: "" },
    kind: kind === "both" ? "" : kind,
    since: startOf(shown.since),
    until: startOf(shown.until, 1),
  };
  /** Stays while one list gives way to another, so a screen reader hears it change. */
  const [count, setCount] = useState("");
  const query = new URLSearchParams(Object.entries(asked).filter(([, value]) => value)).toString();
  return (
    <>
      <PageHeader
        title="Field Journal"
        icon={iconFor("/journal")}
        help="journal"
        actions={<IconLink icon="library" label="Open your library" href="/library" />}
        lead="Every plant, creature and curiosity you’ve found."
        tools={
          <FilterBar
            label="Find discoveries"
            keep="journal"
            active={active}
            onSubmit={() => show(filters)}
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
                <Button
                  kind="quiet"
                  className="favorite"
                  icon="heart"
                  iconOnly="Favorites only"
                  aria-pressed={favorite !== ""}
                  onClick={() => show({ favorite: favorite ? "" : "1" })}
                />
                <IconSwitch label="Show" value={kind} options={KINDS} onChange={(kind) => show({ kind })} />
                <SortMenu
                  value={sort}
                  dir={dir}
                  options={SORTS}
                  onChange={(sort, dir) => show({ sort, dir })}
                />
                <IconSwitch
                  label="View"
                  value={view}
                  options={VIEWS}
                  onChange={(next) => show({ view: next, page: shown.page })}
                />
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
            <Field label="Rarity">
              {(control) => (
                <select
                  {...control}
                  value={filters.tier}
                  onChange={(event) => change({ tier: event.target.value })}
                >
                  <option value="">Any</option>
                  {Object.entries(TIER_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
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
            <label className="filter-check">
              <input
                type="checkbox"
                checked={filters.unwritten !== ""}
                onChange={(event) => change({ unwritten: event.target.checked ? "1" : "" })}
              />
              Not written about yet
            </label>
          </FilterBar>
        }
      />
      <InPageTop slot="list">
        <p role="status" className="small quiet list-count">
          {count}
        </p>
      </InPageTop>
      <Settling>
        <OnShow run={reload} />
        <div className="journal" data-view={view}>
          <WorldTabs
            homes={homes}
            book={book}
            onChoose={(next) => {
              show({ book: next });
              change({ book: next });
            }}
          />
          <div className="journal-desk">
            {/* A new search, filter or order is another list, so nothing of the last one stays. */}
            <Spreads
              key={query}
              query={query}
              place={shown}
              filtered={filtered}
              onCount={setCount}
              onTurn={(page) => show({ page })}
              onShow={(kind) => {
                show({ kind });
                rescueFocus(
                  () => document.querySelector<HTMLElement>(".journal-desk [role=group]"),
                  SLOW_LIST,
                );
              }}
            />
          </div>
        </div>
      </Settling>
    </>
  );
}

interface SpreadsProps {
  query: string;
  place: JournalPlace;
  filtered: boolean;
  onCount: (count: string) => void;
  onTurn: (page: number) => void;
  onShow: (kind: JournalKind) => void;
}

/** Where the arrow keys already mean something, or where the reader is writing. */
const KEEPS_ARROWS =
  "input, select, textarea, [contenteditable], [role=menu], [role=slider], .switch, .sort, .journal-tabs";

/** One spread at a time, turned with the buttons below it or the arrow keys. */
function Spreads({ query, place, filtered, onCount, onTurn, onShow }: SpreadsProps) {
  const { page } = place;
  const resource = useResource<JournalSpread>(`/spreads?${query}&page=${page}`, { keep: true });
  const { data, error } = resource;
  const pages = data?.pages ?? 1;
  const book = useRef<HTMLDivElement>(null);
  const isTurning = useRef(false);
  const isCovered = useIsCovered();
  const turn = (to: number) => {
    if (to < 1 || to > pages) return;
    // A page that could not be read is asked for again, by the same button.
    if (to === page && !error) return;
    isTurning.current = true;
    if (to === page) void resource.reload();
    else onTurn(to);
  };
  const shownPage = data?.page;
  const read = useRef(data);
  useEffect(() => {
    // Only a new answer counts. The spread still shown while another is read says nothing about that one.
    if (!data || read.current === data) return;
    read.current = data;
    // Finds can leave a list, and then its last page is an earlier one.
    if (data.page < page) onTurn(data.page);
  }, [data, page, onTurn]);
  useEffect(() => {
    if (!isTurning.current) return;
    isTurning.current = false;
    // The page's number is its name, so a screen reader hears where the reader is now.
    book.current?.focus({ preventScroll: true });
    // Turned from the foot of a long page, the next one starts at its top.
    const bar = document.querySelector(".page-top")?.getBoundingClientRect().bottom ?? 0;
    if (book.current && book.current.getBoundingClientRect().top < Math.max(0, bar))
      book.current.scrollIntoView({ block: "start" });
  }, [shownPage]);
  useEffect(() => {
    const steps = isCovered ? null : takeSteps();
    if (!steps) return;
    // The window gives focus back to the link that opened it, if that is still there. The steps ended elsewhere.
    const linkTo = (id: string) => book.current?.querySelector<HTMLElement>(`a[href="/journal/${id}"]`);
    rescueFocus(
      () => linkTo(steps.entry) ?? book.current,
      SLOW_LIST,
      () => linkTo(steps.opener),
    );
  }, [isCovered]);
  useEffect(() => {
    if (isCovered) return;
    const press = (event: KeyboardEvent) => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!by || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
        return;
      const at = event.target as Element;
      if (at !== document.body && !at.closest("main")) return;
      if (at.closest(KEEPS_ARROWS) || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      turn((error ? (shownPage ?? page) : page) + by);
    };
    document.addEventListener("keydown", press);
    return () => document.removeEventListener("keydown", press);
  });
  const count = data ? countOf(data, place.kind) : error ? "" : undefined;
  // Before the browser draws, so the count and its list appear together.
  useLayoutEffect(() => {
    if (count !== undefined) onCount(count);
  }, [count, onCount]);
  return (
    <div
      ref={book}
      tabIndex={-1}
      className="stack focus-target"
      role="group"
      aria-label={`Page ${shownPage ?? page} of ${pages}`}
    >
      <Loaded resource={resource} what="discoveries">
        {(spread) => (
          <>
            <Spread
              spread={spread}
              query={query}
              place={place}
              filtered={filtered}
              ribbon={spread.page === 1 && <Ribbon />}
              onShow={onShow}
            />
            <PageNumbers page={spread.page} pages={spread.pages} what="discoveries" onTurn={turn} />
            <Waiting drafts={spread.waiting} />
          </>
        )}
      </Loaded>
    </div>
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
  spread: JournalSpread;
  query: string;
  place: JournalPlace;
  filtered: boolean;
  ribbon: ReactNode;
  onShow: (kind: JournalKind) => void;
}

/** How many finds of the chosen kind there are. */
const countShown = ({ totals }: JournalSpread, kind: JournalKind) =>
  kind === "both" ? totals.fauna + totals.flora + totals.wonders : totals[kind];

/** The count in words. It names the kind, because the others are elsewhere. */
function countOf(spread: JournalSpread, kind: JournalKind): string {
  const count = countShown(spread, kind);
  if (kind === "fauna" || kind === "flora") return `${count} ${KIND_LABEL[kind]}`;
  if (kind === "wonders") return `${count} ${count === 1 ? "artifact or event" : "artifacts and events"}`;
  return `${count} ${count === 1 ? "discovery" : "discoveries"}`;
}

const KIND_NAME = { ...KIND_LABEL, wonders: "artifacts or events" };
const NONE_YET = {
  fauna: "No Fauna yet. Finish an essay to find your first.",
  flora: "No Flora yet. Start something in your library to find your first.",
  wonders:
    "None yet. Write a reflection with a quote to find an artifact, or an essay about two works to see a celestial event.",
};

/** Fauna and Flora on facing pages, or artifacts and events across both. Each view shows them in this order. */
function Spread({ spread, query, place, filtered, ribbon, onShow }: SpreadProps) {
  const { kind, view } = place;
  const { fauna, flora, wonders, totals } = spread;
  if (!countShown(spread, kind)) {
    const others = (["fauna", "flora", "wonders"] as const).filter((one) => totals[one] > 0);
    // Nothing of any kind and nothing narrowed, so the journal is new.
    if (!filtered && !others.length && kind !== "wonders") {
      return (
        <div className="journal-book" data-pages="1">
          {ribbon}
          <div className="journal-leaf journal-invite">
            <p className="serif">Your first discovery is still out there.</p>
            <p>
              Start a book, movie or game to find your first plant. Finish an essay to find your first
              creature.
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
    const isHearts = place.favorite && !place.q && !HIDDEN.some((key) => place[key]);
    const none = kind === "both" ? "discoveries" : KIND_NAME[kind];
    return (
      <div className="empty quiet">
        {ribbon}
        <p>
          {isHearts && !others.length
            ? "No favorites yet. Press a heart to add one."
            : !filtered && kind !== "both"
              ? NONE_YET[kind]
              : others.length
                ? `No ${none} found.`
                : `No ${none} found. Try a different search, or clear your filters.`}
        </p>
        {others.length > 0 && (
          <div className="row">
            {others.slice(0, 2).map((one) => (
              <Button
                key={one}
                icon={KINDS.find(({ value }) => value === one)!.icon}
                onClick={() => onShow(one)}
              >
                Show {one === "wonders" ? "artifacts and events" : KIND_NAME[one]}
              </Button>
            ))}
          </div>
        )}
      </div>
    );
  }
  if (wonders.length) {
    return (
      <div className="journal-book" data-pages="1">
        {ribbon}
        <Wonders wonders={wonders} view={view} />
      </div>
    );
  }
  const all: SectionProps[] = [
    {
      title: "Fauna",
      entries: fauna,
      // A kind the reader has none of says where to find it. One that ran out leaves its side of the spread empty.
      empty: totals.fauna ? "No more Fauna here." : NONE_YET.fauna,
    },
    {
      title: "Flora",
      entries: flora,
      empty: totals.flora ? "No more Flora here." : NONE_YET.flora,
    },
  ];
  const sections = all.filter(({ title }) => {
    const own = title === "Fauna" ? "fauna" : "flora";
    return kind === own || (kind === "both" && (totals[own] > 0 || !filtered));
  });
  return (
    <div className="journal-book" data-pages={sections.length}>
      <Order query={query} spread={spread} kind={kind} />
      {ribbon}
      {sections.map((section) => (
        <Section key={section.title} {...section} view={view} />
      ))}
    </div>
  );
}

/** Left for the window of one discovery, which steps through them in this order. */
function Order({ query, spread, kind }: { query: string; spread: JournalSpread; kind: JournalKind }) {
  const isCovered = useIsCovered();
  useEffect(() => {
    // A window keeps the order that it opened with.
    const { fauna, flora } = spread.totals;
    const total = (kind === "flora" ? 0 : fauna) + (kind === "fauna" ? 0 : flora);
    if (!isCovered || !keptAt(JOURNAL_STEPS))
      leaveFor(JOURNAL_STEPS, { query, total } satisfies JournalSteps);
  }, [isCovered, query, spread, kind]);
  return null;
}

interface SectionProps {
  title: "Fauna" | "Flora";
  entries: JournalEntry[];
  /** Said while this side of the spread has none. */
  empty: string;
}

function Section({ title, entries, empty, view }: SectionProps & { view: JournalView }) {
  const id = useId();
  return (
    <section className="journal-leaf" aria-labelledby={id}>
      <h2 id={id} className="journal-heading">
        {title}
      </h2>
      {entries.length ? (
        <ul className="journal-entries">
          {entries.map((entry) => (
            <Entry key={entry.id} entry={entry} view={view} />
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
  const { observation, nickname, name, tier, kind, foundAt, isNew } = entry;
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
          {isNew && <New />}
        </p>
        {nickname && <p className="small quiet">{name}</p>}
        <p className={excerpt ? "journal-observation" : "journal-observation quiet"}>
          {excerpt || "No observations yet"}
        </p>
        <p className="small quiet">
          {TIER_LABEL[tier]} {KIND_LABEL[kind]} · {bookName(entry)} · {shownDay(foundAt)}
        </p>
      </div>
      <FavoriteButton find={entry} name={shownName(entry)} />
    </li>
  );
}

const New = () => <span className="badge journal-new">New</span>;

/** Artifacts and celestial events. They have no entries to open, so being shown here is being seen. */
function Wonders({ wonders, view }: { wonders: Wonder[]; view: JournalView }) {
  const id = useId();
  const fresh = wonders
    .filter(({ isNew }) => isNew)
    .map((one) => one.id)
    .join();
  useEffect(() => {
    if (fresh) markSeen(fresh.split(","));
  }, [fresh]);
  return (
    <section className="journal-leaf" aria-labelledby={id}>
      <h2 id={id} className="journal-heading">
        Artifacts and celestial events
      </h2>
      <ul className="journal-entries">
        {wonders.map((wonder) => (
          <WonderEntry key={wonder.id} wonder={wonder} view={view} />
        ))}
      </ul>
    </section>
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
        <p className="journal-name serif">
          <span>{name}</span>
          {wonder.isNew && <New />}
        </p>
        <p>{recipe?.about ?? "Couldn’t show its picture."}</p>
        <p className="small quiet">
          {WONDER_LABEL[kind]} · {books.map(bookName).join(" and ")} · {shownDay(foundAt)}
          {essay && (
            <>
              {" · "}
              <Link href={`/essays/${essay.id}`}>{displayTitle(essay.title)}</Link>
            </>
          )}
        </p>
      </div>
      <FavoriteButton find={wonder} name={name} />
    </li>
  );
}

/** The creatures that drafts have yet to earn. */
function Waiting({ drafts }: { drafts: WaitingFauna[] }) {
  const id = useId();
  if (!drafts.length) return null;
  return (
    <section className="journal-waiting" aria-labelledby={id}>
      <h2 id={id} className="small">
        <Icon name="lock" />
        Fauna waiting in your drafts
      </h2>
      <ul>
        {drafts.map(({ essay }) => (
          <li key={essay.id} className="journal-locked">
            <Unshaped size="tiny" />
            <Link href={`/essays/${essay.id}`}>{displayTitle(essay.title)}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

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
