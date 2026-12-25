"use client";

import Link from "next/link";
import { useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import type { ImportSummary } from "@/features/imports/shared/imports";
import {
  WORLD_KINDS,
  WORLD_VIEWS,
  type WorldBookPage,
  type WorldKind,
  type WorldView,
} from "@/features/worlds/shared/worlds";
import { Button, Dialog, Field, Message } from "@/ui/controls";
import { FilterBar } from "@/ui/filter-bar";
import { SearchBox } from "@/ui/search-box";
import { PageHeader } from "@/features/help/client/page-header";
import { Paged } from "@/ui/paged";
import { type Direction, IconSwitch, type SortOption, SortMenu } from "@/ui/switch";
import { IconLink } from "@/ui/icon-link";
import { useKept } from "@/ui/use-kept";
import { useResource } from "@/ui/use-resource";
import { type DiscoveryPage, type Sort, type Status, STATUSES } from "../shared/library";
import { ANY_STATUS, type Medium, MEDIUM_OPTIONS, TALK_KINDS, wordsFor } from "../shared/media";
import { LIBRARY_START as START } from "../shared/filters";
import { AddBook } from "./add-book";
import { LibraryList } from "./library-list";
import { TagManager, TagSelect } from "./tags";

const SORT_OPTIONS = [
  { value: "recent", label: "Date changed", icon: "clock", by: "date" },
  { value: "added", label: "Date added", icon: "added", by: "date" },
  { value: "title", label: "Title", icon: "a-z", by: "name" },
  { value: "author", label: "Author or creator", icon: "author", by: "name" },
  { value: "rating", label: "Rating", icon: "star", by: "score" },
  { value: "finished", label: "Date finished", icon: "status-finished", by: "date" },
] as const satisfies readonly SortOption<Sort>[];

export function LibraryPage() {
  const [shown, setShown] = useKept("library", START);
  const [view, setView] = useKept<WorldView>("library:view", "cards");
  const [filters, setFilters] = useState(shown);
  const [tagVersion, setTagVersion] = useState(0);
  const [adding, setAdding] = useState(false);
  const [tagging, setTagging] = useState(false);
  const change = (next: Partial<typeof START>) => setFilters((current) => ({ ...current, ...next }));
  // Counts what is applied, so the button matches the books on screen.
  const active = [
    shown.medium,
    shown.status,
    shown.tag,
    shown.year,
    shown.hidden,
    shown.kind !== START.kind,
  ].filter(Boolean).length;
  const filtered = Boolean(shown.q) || active > 0;
  const query = new URLSearchParams({
    q: shown.q,
    medium: shown.medium,
    form: shown.form,
    status: shown.status,
    tag: shown.tag,
    year: shown.year,
    kind: shown.kind,
    worlds: "1",
    sort: shown.sort,
    dir: shown.dir,
    hidden: shown.hidden ? "1" : "",
  });
  /** Sorting is not filtering: it applies at once and keeps unapplied filter changes as they are. */
  const sortBy = (sort: Sort, dir: Direction) => {
    change({ sort, dir });
    setShown({ ...shown, sort, dir });
  };
  return (
    <>
      <PageHeader
        title="Library"
        icon={iconFor("/library")}
        help="library"
        lead="Each work is a world. Time with it changes it, and writing brings creatures to it."
        actions={
          <>
            <Button icon="tag" iconOnly="Edit tags" onClick={() => setTagging(true)} />
            <IconLink icon="upload" label="Import" href="/library/import" />
            <Button kind="primary" icon="plus" onClick={() => setAdding(true)}>
              <span>
                Add<span className="phone-hidden"> to library</span>
              </span>
            </Button>
          </>
        }
        tools={
          <FilterBar
            label="Find in your library"
            keep="library"
            active={active}
            onSubmit={() => setShown(filters)}
            onClear={
              filtered
                ? () => {
                    const cleared = { ...START, sort: shown.sort, dir: shown.dir };
                    setFilters(cleared);
                    setShown(cleared);
                  }
                : undefined
            }
            search={
              <SearchBox
                label="Search by title, creator, series or ISBN"
                value={filters.q}
                onChange={(q) => change({ q })}
              />
            }
            end={
              <>
                <SortMenu value={shown.sort} dir={shown.dir} options={SORT_OPTIONS} onChange={sortBy} />
                <IconSwitch label="View" value={view} options={WORLD_VIEWS} onChange={setView} />
              </>
            }
          >
            <Field label="Show">
              {(control) => (
                <select
                  {...control}
                  value={[filters.medium, filters.form].filter(Boolean).join(":")}
                  onChange={(event) => {
                    const [medium = "", form = ""] = event.target.value.split(":");
                    change({ medium: medium as Medium | "", form });
                  }}
                >
                  <option value="">Everything</option>
                  {MEDIUM_OPTIONS.filter(({ value }) => value !== "talk").map(({ value }) => (
                    <option key={value} value={value}>
                      {wordsFor(value).plural.replace(/^./, (first) => first.toUpperCase())}
                    </option>
                  ))}
                  <optgroup label="Talks">
                    <option value="talk">All talks</option>
                    {TALK_KINDS.map(({ value, label }) => (
                      <option key={value} value={`talk:${value}`}>
                        {label}s
                      </option>
                    ))}
                  </optgroup>
                </select>
              )}
            </Field>
            <Field label="Status">
              {(control) => (
                <select
                  {...control}
                  value={filters.status}
                  onChange={(event) => change({ status: event.target.value as Status | "" })}
                >
                  <option value="">Any status</option>
                  {STATUSES.map(({ value }) => (
                    <option key={value} value={value}>
                      {(filters.medium ? wordsFor(filters.medium).status : ANY_STATUS)[value]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Kind of world">
              {(control) => (
                <select
                  {...control}
                  value={filters.kind}
                  onChange={(event) => change({ kind: event.target.value as WorldKind })}
                >
                  {WORLD_KINDS.map((kind) => (
                    <option key={kind.value} value={kind.value}>
                      {kind.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <YearSelect
              key={`years ${tagVersion}`}
              value={filters.year}
              onChange={(year) => change({ year })}
            />
            <TagSelect key={tagVersion} value={filters.tag} onChange={(tag) => change({ tag })} />
            <label className="filter-check">
              <input
                type="checkbox"
                checked={filters.hidden}
                onChange={(event) => change({ hidden: event.target.checked })}
              />
              Only hidden works
            </label>
          </FilterBar>
        }
      />
      <Waiting />
      <Paged<WorldBookPage> main path={`/books?${query}`} what="works">
        {({ books }, { reload }) => (
          <LibraryList
            books={books}
            view={view}
            isDated={shown.sort === "finished" || shown.year !== ""}
            reload={reload}
            onChanged={() => setTagVersion((version) => version + 1)}
            empty={
              filtered
                ? "Nothing matches. Change the search or filters, or choose Clear filters."
                : "Books, movies, TV shows, games, articles and talks will appear here. Add one by hand or import a file."
            }
          />
        )}
      </Paged>
      <AddBook open={adding} onClose={() => setAdding(false)} />
      <Dialog
        title="Tags"
        open={tagging}
        onClose={() => {
          setTagging(false);
          setTagVersion((version) => version + 1);
        }}
      >
        <TagManager />
      </Dialog>
    </>
  );
}

/** Only years the reader finished something in are offered. */
function YearSelect({ value, onChange }: { value: string; onChange: (year: string) => void }) {
  const known = useResource<{ years: string[] }>("/finished-years");
  const years = known.data?.years ?? [];
  return (
    <Field label="Finished in">
      {(control) => (
        <select {...control} value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">Any year</option>
          {(value && !years.includes(value) ? [value, ...years] : years).map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** Point at an import or discoveries that are waiting. Neither asks for attention again once opened. */
function Waiting() {
  const open = useResource<{ current: ImportSummary | null }>("/imports/current");
  const found = useResource<DiscoveryPage>("/discoveries");
  const count = (found.data?.planets ?? 0) + (found.data?.flora ?? 0);
  return (
    <>
      {open.data?.current && (
        <Message>
          <p>
            {open.data.current.state === "applying"
              ? "An import stopped partway. What was added is safe."
              : "An import is waiting for your review."}
          </p>
          <div>
            <Link className="button" href="/library/import">
              Continue the import
            </Link>
          </div>
        </Message>
      )}
      {count > 0 && (
        <Message>
          <p>
            {count} {count === 1 ? "discovery is" : "discoveries are"} waiting in your library.
          </p>
          <div>
            <Link className="button" href="/library/discoveries">
              See what you found
            </Link>
          </div>
        </Message>
      )}
    </>
  );
}
