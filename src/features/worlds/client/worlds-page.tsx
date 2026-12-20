"use client";

import Link from "next/link";
import { useState } from "react";
import { type DiscoveryPage, type Status, STATUSES, statusLabel } from "@/features/library/shared/library";
import { Button, Field, Message } from "@/ui/controls";
import { Paged } from "@/ui/paged";
import { useKept } from "@/ui/use-kept";
import { useResource } from "@/ui/use-resource";
import { climateLabel, describePlanet } from "../shared/planet";
import {
  WORLD_KINDS,
  WORLD_SORTS,
  WORLD_VIEWS,
  type World,
  type WorldKind,
  type WorldPage,
  type WorldSort,
  type WorldView,
} from "../shared/worlds";
import { Globe, Portrait } from "./art";
import { Settling } from "./settling";

interface Filters {
  q: string;
  status: Status | "";
  kind: WorldKind;
  sort: WorldSort;
}
const START: Filters = { q: "", status: "", kind: "all", sort: "added" };

const count = (total: number, one: string) => `${total} ${one}${total === 1 ? "" : "s"}`;

export function WorldsPage() {
  const [view, setView] = useKept<WorldView>("worlds:view", "map");
  const [shown, setShown] = useKept<Filters>("worlds:shown", START);
  const [filters, setFilters] = useState(shown);
  const change = (next: Partial<Filters>) => setFilters((current) => ({ ...current, ...next }));
  const filtered = JSON.stringify(shown) !== JSON.stringify(START);
  const query = new URLSearchParams(Object.entries(shown).filter(([, value]) => value));
  return (
    <>
      <div className="row row-between">
        <h1>Worlds</h1>
        <Link className="button" href="/journal">
          Open the Field Journal
        </Link>
      </div>
      <p className="quiet">Each book is a world. Reading changes it, and writing brings creatures to it.</p>
      <Unopened />
      <search>
        <form
          className="panel filters"
          aria-label="Find worlds"
          onSubmit={(event) => {
            event.preventDefault();
            setShown(filters);
          }}
        >
          <Field label="Title, author or series">
            {(control) => (
              <input
                {...control}
                type="search"
                autoComplete="off"
                value={filters.q}
                onChange={(event) => change({ q: event.target.value })}
              />
            )}
          </Field>
          <Field label="Reading status">
            {(control) => (
              <select
                {...control}
                value={filters.status}
                onChange={(event) => change({ status: event.target.value as Status | "" })}
              >
                <option value="">Any status</option>
                <Options options={STATUSES} />
              </select>
            )}
          </Field>
          <Field label="Kind">
            {(control) => (
              <select
                {...control}
                value={filters.kind}
                onChange={(event) => change({ kind: event.target.value as WorldKind })}
              >
                <Options options={WORLD_KINDS} />
              </select>
            )}
          </Field>
          <Field label="Sort by">
            {(control) => (
              <select
                {...control}
                value={filters.sort}
                onChange={(event) => change({ sort: event.target.value as WorldSort })}
              >
                <Options options={WORLD_SORTS} />
              </select>
            )}
          </Field>
          <div className="row">
            <Button type="submit" icon="search">
              Show worlds
            </Button>
            {filtered && (
              <Button
                onClick={(event) => {
                  event.currentTarget.form?.querySelector("input")?.focus();
                  setFilters(START);
                  setShown(START);
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
        </form>
      </search>
      <div className="row" role="group" aria-label="View">
        {WORLD_VIEWS.map((option) => (
          <Button
            key={option.value}
            aria-pressed={view === option.value}
            onClick={() => setView(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
      <Settling>
        <Paged<WorldPage> path={`/worlds?${query}`} what="worlds">
          {({ worlds }) =>
            worlds.length ? (
              <WorldList worlds={worlds} view={view} />
            ) : (
              <p className="empty quiet">
                {filtered
                  ? "No worlds match. Change the search, then choose Show worlds."
                  : "Your first world appears when you add a book to your library."}
              </p>
            )
          }
        </Paged>
      </Settling>
    </>
  );
}

export function Options({ options }: { options: readonly { value: string; label: string }[] }) {
  return options.map((option) => (
    <option key={option.value} value={option.value}>
      {option.label}
    </option>
  ));
}

/** Point at discoveries from an import. Their worlds stay off this page until the reader opens them. */
function Unopened() {
  const { data } = useResource<DiscoveryPage>("/discoveries");
  if (!data || !(data.planets + data.flora)) return null;
  return (
    <Message>
      <p>Your import found worlds you have not seen yet.</p>
      <div>
        <Link className="button" href="/library/discoveries">
          Open your discoveries
        </Link>
      </div>
    </Message>
  );
}

const systemText = ({ series, seriesPlace, works }: World) =>
  [
    series && `${series}${seriesPlace === null ? "" : `, number ${seriesPlace}`}`,
    works > 0 && count(works, "work"),
  ]
    .filter(Boolean)
    .join(" · ");

/** The same books in the same order, whichever way they are shown. */
function WorldList({ worlds, view }: { worlds: World[]; view: WorldView }) {
  const isMap = view === "map";
  return (
    <ul className={isMap ? "sky world-map" : `world-${view}`} data-theme={isMap ? "night" : undefined}>
      {worlds.map((world) => {
        const system = systemText(world);
        const { bookId, title, recipe, stage, moons, influence, residents } = world;
        return (
          <li key={bookId} className={view === "grid" || view === "cards" ? "card" : undefined}>
            <Link className="world-link" href={`/worlds/${bookId}`}>
              <span className={isMap ? (system ? "orbit" : undefined) : "sky"}>
                <Globe
                  recipe={recipe}
                  stage={stage}
                  moons={moons}
                  influence={influence}
                  size={view === "cards" ? "medium" : "small"}
                />
              </span>
              <span className="serif">{title}</span>
            </Link>
            {view !== "grid" && system && <span className="small quiet">{system}</span>}
            {view === "list" && (
              <>
                <span className="small quiet">{world.author || "Author not recorded"}</span>
                <span className="badge">{statusLabel(world.status)}</span>
                <span className="small">{residents ? count(residents, "resident") : "No residents yet"}</span>
              </>
            )}
            {view === "cards" && <Details world={world} />}
          </li>
        );
      })}
    </ul>
  );
}

function Details({ world: { recipe, stage, moons, residents, previews } }: { world: World }) {
  return (
    <>
      {recipe && (
        <p className="small">
          {climateLabel(recipe.climate)}. {describePlanet(recipe, stage).landscape}
        </p>
      )}
      <p className="small quiet">
        {moons ? count(moons, "moon") : "No moons"} ·{" "}
        {residents ? count(residents, "resident") : "No residents yet"}
      </p>
      {previews.length > 0 && (
        <p className="row sky">
          {previews.map((specimen) => (
            <Portrait key={specimen.id} specimen={specimen} label={specimen.name} />
          ))}
        </p>
      )}
    </>
  );
}
