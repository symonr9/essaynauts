"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import { PageHeader } from "@/features/help/client/page-header";
import { api } from "@/ui/api";
import { Button } from "@/ui/controls";
import { FilterBar } from "@/ui/filter-bar";
import { Icon } from "@/ui/icon";
import { InPageTop } from "@/ui/page-top";
import { SearchBox } from "@/ui/search-box";
import { type Direction, IconSwitch, SortMenu } from "@/ui/switch";
import { useKept } from "@/ui/use-kept";
import { MoreHere, useMore } from "@/ui/use-more";
import { useResource } from "@/ui/use-resource";
import {
  PLANET_VIEWS,
  type PlanetCard,
  type PlanetPage,
  type PlanetSort,
  type PlanetView,
} from "../shared/planets";
import type { Lived } from "../shared/planet-life";
import { type JournalEntry, type JournalPage, shownName, type Specimen } from "../shared/worlds";
import { Later, PlanetArt, planetPath, Portrait } from "./art";
import { live } from "./living";
import { LogLine } from "./planet-log";
import { FavoriteButton } from "./favorite";
import { PLANET_ORDERS } from "./place-picker";
import { askPlace, carries, type Find, placeFinds, useDrop } from "./placing";
import { unplacedJournal } from "./journal-place";
import { Settling } from "./settling";

interface Place {
  q: string;
  favorite: boolean;
  sort: PlanetSort;
  dir: Direction;
}
const START: Place = { q: "", favorite: false, sort: "found", dir: "desc" };
/** Best match belongs to a find that looks for a planet. */
const ORDERS = PLANET_ORDERS.filter(({ value }) => value !== "match");

export function PlanetsPage() {
  const [place, setPlace] = useKept<Place>("planets", START);
  const [view, setView] = useKept<PlanetView>("planets:view", "grid");
  const [typed, setTyped] = useState(place.q);
  const [page, setPage] = useState<PlanetPage | null>(null);
  // Kept here, because new finds that are shown draw everything below again.
  const [away, setAway] = useState<Lived["away"]>(null);
  const change = (next: Partial<Place>) => setPlace({ ...place, ...next });
  const isFiltered = place.q !== "" || place.favorite;
  const query = new URLSearchParams({
    ...(place.q && { q: place.q }),
    ...(place.favorite && { favorite: "1" }),
    ...{ sort: place.sort, dir: place.dir },
  }).toString();
  return (
    <>
      <PageHeader
        title="Planets"
        icon={iconFor("/planets")}
        help="planets"
        lead="Places you’ve found. Fill them with what you discover."
        tools={
          <FilterBar
            label="Find planets"
            keep="planets"
            active={0}
            onSubmit={() => change({ q: typed.trim() })}
            onClear={
              isFiltered
                ? () => {
                    setTyped("");
                    change({ q: "", favorite: false });
                  }
                : undefined
            }
            search={<SearchBox label="Search by name or work" value={typed} onChange={setTyped} />}
            end={
              <>
                <Button
                  kind="quiet"
                  className="favorite"
                  icon="heart"
                  iconOnly="Favorites only"
                  aria-pressed={place.favorite}
                  onClick={() => change({ favorite: !place.favorite })}
                />
                <SortMenu
                  value={place.sort}
                  dir={place.dir}
                  options={ORDERS}
                  onChange={(sort, dir) => change({ sort, dir })}
                />
                <IconSwitch label="View" value={view} options={PLANET_VIEWS} onChange={setView} />
              </>
            }
          />
        }
      />
      <InPageTop slot="list">
        <p role="status" className="small quiet list-count">
          {page && `${page.total} ${page.total === 1 ? "planet" : "planets"}`}
        </p>
      </InPageTop>
      <Settling>
        <Homeless />
        {page && <Until until={page.until} />}
        <Away planets={page?.planets} away={away} onAway={setAway} />
        <PlanetList key={query} query={query} view={view} isFiltered={isFiltered} onRead={setPage} />
      </Settling>
    </>
  );
}

const LAST_LOOK = "essaynauts:planets";
/** When the reader last looked, from this device. Where nothing can be kept there, nobody was away. */
function lastLook(): string | null {
  try {
    const before = localStorage.getItem(LAST_LOOK);
    return before && !Number.isNaN(Date.parse(before)) ? new Date(before).toISOString() : null;
  } catch {
    return null;
  }
}
function keepLook(): void {
  try {
    localStorage.setItem(LAST_LOOK, new Date().toISOString());
  } catch {
    // Nobody was away, then.
  }
}
/** Planets filled in by one request. */
const TOGETHER = 100;

interface AwayProps {
  planets: PlanetCard[] | undefined;
  away: Lived["away"];
  onAway: (away: Lived["away"]) => void;
}
/** Fills in the planets as they are shown, and says what happened since the last look. */
function Away({ planets, away, onAway }: AwayProps) {
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => void (isHere.current = false);
  }, []);
  const seen = useRef(new Set<string>());
  const since = useRef<string | null | undefined>(undefined);
  const fresh = planets?.map(({ id }) => id).join();
  useEffect(() => {
    const ids = fresh?.split(",").filter((id) => id && !seen.current.has(id)) ?? [];
    if (!ids.length) return;
    for (const id of ids) seen.current.add(id);
    since.current ??= lastLook();
    const fill = async () => {
      for (let from = 0; from < ids.length; from += TOGETHER) {
        const lived = await live(ids.slice(from, from + TOGETHER), since.current);
        // After a problem, or when the reader has left, the next visit tells it all.
        if (!lived || !isHere.current) continue;
        keepLook();
        // More planets can have more to tell since the same moment.
        if (lived.away?.total) onAway(lived.away);
      }
    };
    void fill();
  }, [fresh, onAway]);
  return (
    <div role="status" className={away ? "planets-away" : undefined}>
      {away && (
        <>
          <p>
            While you were away, {away.total} {away.total === 1 ? "thing" : "things"} happened on your
            planets.
          </p>
          {away.big.length > 0 && (
            <ul>
              {away.big.map(({ id, parts, planet }) => (
                <li key={id}>
                  <LogLine parts={parts} />{" "}
                  <Link className="small" href={planetPath(planet.id)}>
                    {planet.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/** How far the next planet is. */
function Until({ until: { left, every } }: { until: PlanetPage["until"] }) {
  return (
    <p className="planets-until small quiet">
      <span id="planets-until">
        {left} more {left === 1 ? "work" : "works"} until your next planet
      </span>
      {every > 1 && (
        <progress
          className="thin-progress"
          aria-labelledby="planets-until"
          value={every - left}
          max={every}
        />
      )}
    </p>
  );
}

interface PlanetListProps {
  query: string;
  view: PlanetView;
  isFiltered: boolean;
  onRead: (page: PlanetPage) => void;
}

function PlanetList({ query, view, isFiltered, onRead }: PlanetListProps) {
  const list = useMore<PlanetPage>(`/planets?${query}`, { keep: true });
  const { pages } = list;
  const planets = pages?.flatMap((page) => page.planets) ?? [];
  useEffect(() => {
    const last = pages?.at(-1);
    // Every planet that is shown, because Back opens several pages at once.
    if (last) onRead({ ...last, planets: pages!.flatMap((page) => page.planets) });
  }, [pages, onRead]);
  const told = useRef(new Set<string>());
  const fresh = planets
    .filter(({ isNew }) => isNew)
    .map(({ id }) => id)
    .join();
  useEffect(() => {
    // Being shown here is being seen. The badge stays until the reader comes back.
    const ids = fresh.split(",").filter((id) => id && !told.current.has(id));
    if (!ids.length) return;
    for (const id of ids) told.current.add(id);
    void api("POST", "/planets/seen", { ids: ids.slice(0, 100) }).catch(() => {});
  }, [fresh]);
  if (list.pages && !planets.length) {
    return (
      <div className="empty quiet">
        <p>
          {isFiltered
            ? "No planets found. Try a different search, or clear your filters."
            : "No planets yet. Add a book, movie or game to find your first."}
        </p>
        {!isFiltered && (
          <p>
            <Link className="button" href="/library">
              <Icon name="library" />
              Open your library
            </Link>
          </p>
        )}
      </div>
    );
  }
  return (
    <>
      {planets.length > 0 && (
        <ul className={view === "map" ? "world-map" : "planet-cards"}>
          {planets.map((planet) =>
            view === "map" ? (
              <OnMap key={planet.id} planet={planet} />
            ) : (
              <Card key={planet.id} planet={planet} capacity={pages!.at(-1)!.capacity} />
            ),
          )}
        </ul>
      )}
      <MoreHere list={list} what="planets" />
    </>
  );
}

const New = () => <span className="badge journal-new">New</span>;

function OnMap({ planet }: { planet: PlanetCard }) {
  const drop = useDrop(planet);
  return (
    <li {...drop}>
      <Link className="world-link" href={planetPath(planet.id)}>
        <Later className="art-globe-small">{() => <PlanetArt planet={planet} />}</Later>
        <span>{planet.name}</span>
        {planet.isNew && <New />}
      </Link>
    </li>
  );
}

function Card({ planet, capacity }: { planet: PlanetCard; capacity: number }) {
  const { id, name, from, residents, previews } = planet;
  const drop = useDrop(planet);
  return (
    <li className="card planet-card" {...drop}>
      <Later className="art-globe-medium">{() => <PlanetArt planet={planet} size="medium" />}</Later>
      <div className="planet-words">
        <h2 className="serif">
          <Link className="card-link" href={planetPath(id)}>
            {name}
          </Link>
          {planet.isNew && <New />}
        </h2>
        <p className="small quiet">
          {from ? `${from.title}${from.more ? ` and ${from.more} more` : ""}` : "From hidden works"}
        </p>
      </div>
      <FavoriteButton find={planet} name={name} of="planet" />
      <div className="planet-residents">
        {previews.map((one) => (
          <Resident key={one.id} preview={one} home={planet} />
        ))}
        <span className="small quiet">
          {residents ? `${residents} of ${capacity}` : "Nobody lives here yet"}
        </span>
      </div>
    </li>
  );
}

/** A small picture that can be carried to another planet. The planet's page does the same with a menu. */
function Resident({ preview, home }: { preview: PlanetCard["previews"][number]; home: PlanetCard }) {
  const { id, name, picture, isForming } = preview;
  const find: Find = {
    ...{ id, name, isForming, nickname: "", kind: "fauna", tier: "common", recipe: null },
    planet: { id: home.id, name: home.name },
  };
  return (
    <Link href={`/journal/${id}`} tabIndex={-1} aria-label={name} data-tip={name} {...carries([find])}>
      <Later className="art-sprite-tiny">
        {() => <Portrait specimen={{ recipe: picture, isForming }} size="tiny" />}
      </Later>
    </Link>
  );
}

/** This many show at once. The Field Journal lists the rest. */
const WAITING = 24;

/** Finds without a planet, to place one by one, several together or all at once. */
function Homeless() {
  const { data } = useResource<JournalPage>("/journal?planet=none&sort=found", { keep: true });
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null);
  const drop = useDrop(null);
  if (!data?.total) return null;
  const finds = data.specimens.slice(0, WAITING);
  const picked = finds.filter(({ id }) => chosen?.has(id));
  const toggle = (id: string) =>
    setChosen((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <section className="homeless" aria-labelledby="homeless-title" {...drop}>
      <h2 id="homeless-title" className="small quiet">
        Not placed yet
      </h2>
      <ul>
        {finds.map((find) => (
          <Waiting
            key={find.id}
            find={find}
            isChosen={chosen === null ? null : chosen.has(find.id)}
            carried={chosen?.has(find.id) ? picked : [find]}
            onPress={() => (chosen === null ? placeFinds([find]) : toggle(find.id))}
          />
        ))}
        {data.total > finds.length && (
          <li>
            <Link className="small" href={unplacedJournal()}>
              {data.total - finds.length} more
            </Link>
          </li>
        )}
      </ul>
      <div className="row">
        {finds.length > 1 && (
          <Button
            kind="quiet"
            icon="task"
            iconOnly="Select several"
            aria-pressed={chosen !== null}
            onClick={() => setChosen(chosen === null ? new Set() : null)}
          />
        )}
        {chosen === null ? (
          <Button icon="place" onClick={() => askPlace({ what: "suggest" })}>
            {data.total === 1 ? "Find it a place" : "Place them"}
          </Button>
        ) : (
          <Button
            icon="place"
            aria-disabled={!picked.length}
            onClick={() => placeFinds(picked, { onPlaced: () => setChosen(null) })}
          >
            Place {picked.length} selected
          </Button>
        )}
      </div>
    </section>
  );
}

interface WaitingProps {
  find: JournalEntry;
  /** Null while the reader is not selecting. */
  isChosen: boolean | null;
  carried: Specimen[];
  onPress: () => void;
}

function Waiting({ find, isChosen, carried, onPress }: WaitingProps) {
  const name = shownName(find);
  return (
    <li>
      <button
        type="button"
        className="homeless-find"
        aria-label={isChosen === null ? `Place ${name}` : `Select ${name}`}
        aria-pressed={isChosen ?? undefined}
        data-tip={name}
        onClick={onPress}
        {...carries(carried)}
      >
        <Portrait specimen={find} size="tiny" />
      </button>
    </li>
  );
}
