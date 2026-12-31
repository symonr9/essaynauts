"use client";

import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { ApiError, messageOf } from "@/ui/api";
import { Button, CancelButton, Dialog, Field, Message, useFinish } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { Icon, type IconName } from "@/ui/icon";
import { SearchBox } from "@/ui/search-box";
import { type SortOption, SortMenu, type Direction } from "@/ui/switch";
import { MoreHere, useMore } from "@/ui/use-more";
import { useResource } from "@/ui/use-resource";
import { PLANET_SORTS, type PlanetCard, type PlanetPage, type PlanetSort } from "../shared/planets";
import { TIER_LABEL } from "../shared/random";
import { type JournalPage, KIND_LABEL, shownName } from "../shared/worlds";
import { Later, PlanetArt, Portrait } from "./art";
import { askPlace, type Find, keepFocus, move, moveTo, nameFinds, useAsked } from "./placing";
import { SuggestPlaces } from "./suggest-places";

const SORT_ICON: Record<PlanetSort, IconName> = {
  found: "clock",
  name: "a-z",
  residents: "fauna",
  match: "star",
};
const SORT_BY = { found: "date", name: "name", residents: "score", match: "score" } as const;
/** Best match belongs to a find that looks for a planet. */
export const PLANET_ORDERS: SortOption<PlanetSort>[] = PLANET_SORTS.map((option) => ({
  ...option,
  icon: SORT_ICON[option.value],
  by: SORT_BY[option.value],
}));
const BEST_FIRST = [...PLANET_ORDERS].sort(
  (one, other) => Number(other.value === "match") - Number(one.value === "match"),
);

/** The windows for placing finds, over whatever page is open. */
export function PlaceWindows() {
  const asked = useAsked();
  const close = () => askPlace(null);
  if (!asked) return null;
  if (asked.what === "suggest") return <SuggestPlaces onClose={close} />;
  const { finds, isNew, onPlaced } = asked;
  const isOne = finds.length === 1;
  return (
    <Dialog
      title={
        isNew && isOne
          ? `You found new ${KIND_LABEL[finds[0]!.kind]}`
          : isOne
            ? `Place ${nameFinds(finds)}`
            : `Place ${finds.length} finds`
      }
      open
      onClose={close}
      wide
    >
      <Picker finds={finds} isNew={isNew} onPlaced={onPlaced} />
    </Dialog>
  );
}

interface PickerProps {
  finds: Find[];
  isNew?: boolean;
  onPlaced?: () => void;
}

interface Wanted {
  q: string;
  favorite: boolean;
  hasRoom: boolean;
  sort: PlanetSort;
  dir: Direction;
}

function Picker({ finds, isNew, onPlaced = keepFocus }: PickerProps) {
  const finish = useFinish();
  const [typed, setTyped] = useState("");
  const [wanted, setWanted] = useState<Wanted>({
    ...{ q: "", favorite: false, hasRoom: true },
    ...{ sort: "match", dir: "desc" },
  });
  const [chosen, setChosen] = useState<PlanetCard | null>(null);
  const [capacity, setCapacity] = useState<number | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  /** On a full planet, who gives up their place. */
  const [leaving, setLeaving] = useState("");
  /** Read the planets again when what they showed turned out to be old. */
  const [reading, setReading] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A choice is one press to make again, so leaving asks nothing.
  useEntered({ dirty: false, busy });
  const change = (next: Partial<Wanted>) => setWanted((now) => ({ ...now, ...next }));
  const find = finds.length === 1 ? finds[0]! : null;
  // Whoever lives there already needs no room.
  const newcomers = (id: string) => finds.filter(({ planet }) => planet?.id !== id).length;
  const isFull = (planet: PlanetCard) =>
    capacity !== null && planet.residents + newcomers(planet.id) > capacity;
  const mustSwap = chosen !== null && isFull(chosen);
  const query = new URLSearchParams({
    ...(wanted.q && { q: wanted.q }),
    ...(wanted.favorite && { favorite: "1" }),
    ...(wanted.hasRoom && { room: String(finds.length) }),
    ...{ sort: wanted.sort, dir: wanted.dir },
    for: finds.map(({ id }) => id).join(","),
  }).toString();
  const save = async () => {
    if (!chosen || busy) return;
    if (mustSwap && !leaving) {
      setError("Choose who makes room first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (mustSwap)
        await move(
          [
            { id: leaving, to: null },
            { id: finds[0]!.id, to: chosen.id },
          ],
          `${nameFinds(finds)} lives on ${chosen.name} now.`,
        );
      else await moveTo(finds, chosen);
      finish();
      onPlaced();
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
      if (reason instanceof ApiError && reason.status === 409) {
        setChosen(null);
        setLeaving("");
        setReading((times) => times + 1);
      }
    }
  };
  return (
    <div className="place-picker">
      <Introduction finds={finds} isNew={isNew} />
      <div className="row row-between">
        <h3>{finds.length === 1 ? "Where should it live?" : "Where should they live?"}</h3>
        <span role="status" className="small quiet">
          {total !== null && `${total} ${total === 1 ? "planet" : "planets"}`}
        </span>
      </div>
      <search>
        <form
          className="place-tools"
          aria-label="Find planets"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            change({ q: typed.trim() });
          }}
        >
          <SearchBox
            label="Search planets by name or work"
            placeholder="Search planets or works"
            value={typed}
            onChange={(next) => {
              setTyped(next);
              if (!next) change({ q: "" });
            }}
          />
          <Button
            kind="quiet"
            className="favorite"
            icon="heart"
            iconOnly="Favorites only"
            aria-pressed={wanted.favorite}
            onClick={() => change({ favorite: !wanted.favorite })}
          />
          <button
            type="button"
            className="chip-toggle"
            aria-pressed={wanted.hasRoom}
            onClick={() => change({ hasRoom: !wanted.hasRoom })}
          >
            {wanted.hasRoom && <Icon name="check" />}
            Has room
          </button>
          <span className="place-sort">
            <SortMenu
              value={wanted.sort}
              dir={wanted.dir}
              options={BEST_FIRST}
              onChange={(sort, dir) => change({ sort, dir })}
            />
          </span>
        </form>
      </search>
      <Planets
        key={`${reading} ${query}`}
        query={query}
        finds={finds}
        isFull={isFull}
        chosen={chosen}
        onChoose={(planet) => {
          setChosen(planet);
          setLeaving("");
          setError(null);
        }}
        onRead={(page) => {
          setCapacity(page.capacity);
          setTotal(page.total);
        }}
        isFiltered={wanted.q !== "" || wanted.favorite}
        onEveryone={wanted.hasRoom ? () => change({ hasRoom: false }) : undefined}
      />
      <div className="place-foot">
        {find && mustSwap && <Leaving planet={chosen} value={leaving} onChange={setLeaving} />}
        {error && <Message tone="bad">{error}</Message>}
        <div className="row place-actions">
          <CancelButton busy={busy} label="Not now" />
          <Button
            kind="primary"
            busy={busy}
            aria-disabled={!chosen || busy || (mustSwap && !find)}
            onClick={() => void save()}
          >
            {chosen ? `${mustSwap ? "Swap onto" : "Place on"} ${chosen.name}` : "Place"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Introduction({ finds, isNew }: { finds: Find[]; isNew?: boolean }) {
  const [first] = finds;
  if (finds.length > 1 || !first) {
    return (
      <ul className="place-finds" aria-label="Finds to place">
        {finds.slice(0, 12).map((find) => (
          <li key={find.id} data-tip={shownName(find)}>
            <Portrait specimen={find} size="tiny" label={shownName(find)} />
          </li>
        ))}
        {finds.length > 12 && <li className="small quiet">and {finds.length - 12} more</li>}
      </ul>
    );
  }
  return (
    <div className="place-find">
      <span className="sky journal-frame">
        <Portrait specimen={first} size="small" />
      </span>
      <div>
        {isNew && <p className="place-name serif">{shownName(first)}</p>}
        <p className="small quiet">
          {TIER_LABEL[first.tier]} {KIND_LABEL[first.kind]} ·{" "}
          {first.planet ? `Lives on ${first.planet.name}` : "Not placed yet"}
        </p>
      </div>
    </div>
  );
}

interface PlanetsProps {
  query: string;
  finds: Find[];
  isFull: (planet: PlanetCard) => boolean;
  chosen: PlanetCard | null;
  onChoose: (planet: PlanetCard) => void;
  onRead: (page: PlanetPage) => void;
  isFiltered: boolean;
  /** Look at full planets too. */
  onEveryone?: () => void;
}

function Planets(props: PlanetsProps) {
  const { query, finds, isFull, chosen, onChoose, onRead, isFiltered, onEveryone } = props;
  const list = useMore<PlanetPage>(`/planets?${query}`);
  const name = useId();
  const last = list.pages?.at(-1);
  const read = useRef(onRead);
  useEffect(() => void (read.current = onRead), [onRead]);
  useEffect(() => void (last && read.current(last)), [last]);
  const planets = list.pages?.flatMap((page) => page.planets) ?? [];
  const isMany = finds.length > 1;
  return (
    <div className="pick-scroll" tabIndex={-1}>
      <fieldset className="place-planets">
        <legend className="visually-hidden">Planets</legend>
        {planets.map((planet) => {
          const isHome = finds.every((find) => find.planet?.id === planet.id);
          const full = isFull(planet);
          return (
            <label key={planet.id} className="place-planet" data-full={full || undefined}>
              <input
                className="drawn-input"
                type="radio"
                name={name}
                checked={chosen?.id === planet.id}
                // For one find, a full planet can swap someone.
                disabled={isHome || (full && isMany)}
                onChange={() => onChoose(planet)}
              />
              <Later className="art-globe-small">{() => <PlanetArt planet={planet} />}</Later>
              <strong>{planet.name}</strong>
              <span className="small quiet">
                {isHome
                  ? `${isMany ? "Live" : "Lives"} here now`
                  : full
                    ? isMany
                      ? "Not enough room"
                      : "Full, swap someone"
                    : planet.residents
                      ? `${planet.residents} ${planet.residents === 1 ? "lives" : "live"} here`
                      : "Empty"}
              </span>
            </label>
          );
        })}
        {list.pages && !planets.length && (
          <div className="empty quiet">
            <p>
              {isFiltered
                ? "No planets found. Try a different search."
                : onEveryone
                  ? "No planet has room right now. Add to your library to find another."
                  : "No planets yet. Add something to your library to find your first."}
            </p>
            {onEveryone && (
              <div>
                <Button onClick={onEveryone}>Show full planets too</Button>
              </div>
            )}
          </div>
        )}
        <div className="place-more">
          <MoreHere list={list} what="planets" />
        </div>
      </fieldset>
    </div>
  );
}

interface LeavingProps {
  planet: PlanetCard;
  value: string;
  onChange: (id: string) => void;
}

/** A full planet takes someone new only when someone leaves. */
function Leaving({ planet, value, onChange }: LeavingProps) {
  const { data, error } = useResource<JournalPage>(`/journal?planet=${planet.id}&sort=name&dir=asc`);
  return (
    <Field
      label={`${planet.name} is full. Who makes room?`}
      hint="They’ll wait under Not placed yet."
      error={error}
    >
      {(control) => (
        <select {...control} value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">Choose someone</option>
          {data?.specimens.map((one) => (
            <option key={one.id} value={one.id}>
              {shownName(one)}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
