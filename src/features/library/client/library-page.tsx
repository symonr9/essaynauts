"use client";

import Link from "next/link";
import { useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import type { ImportSummary } from "@/features/imports/shared/imports";
import { Button, Dialog, Field, Message } from "@/ui/controls";
import { FilterBar } from "@/ui/filter-bar";
import { SearchBox } from "@/ui/search-box";
import { PageHeader } from "@/features/help/client/page-header";
import { Paged } from "@/ui/paged";
import { type Direction, IconSwitch, type SortOption, SortSwitch, type SwitchOption } from "@/ui/switch";
import { useKept } from "@/ui/use-kept";
import { useResource } from "@/ui/use-resource";
import {
  type BookPage,
  type DiscoveryPage,
  type Sort,
  type Status,
  statusLabel,
  STATUSES,
} from "../shared/library";
import { AddBook } from "./add-book";
import { BookCover } from "./cover";
import { TagManager, TagSelect } from "./tags";

const START = {
  q: "",
  status: "" as Status | "",
  tag: "",
  sort: "recent" as Sort,
  dir: "desc" as Direction,
  hidden: false,
};

const SORT_OPTIONS = [
  { value: "recent", label: "Date changed", icon: "clock", first: "desc" },
  { value: "added", label: "Date added", icon: "added", first: "desc" },
  { value: "title", label: "Title", icon: "a-z", first: "asc" },
  { value: "author", label: "Author", icon: "author", first: "asc" },
  { value: "rating", label: "Rating", icon: "star", first: "desc" },
] as const satisfies readonly SortOption<Sort>[];

type View = "grid" | "rows";
const VIEWS = [
  { value: "grid", label: "Grid", icon: "grid" },
  { value: "rows", label: "List", icon: "rows" },
] as const satisfies readonly SwitchOption<View>[];

export function LibraryPage() {
  const [shown, setShown] = useKept("library", START);
  const [view, setView] = useKept<View>("library:layout", "grid");
  const [filters, setFilters] = useState(shown);
  const [tagVersion, setTagVersion] = useState(0);
  const [adding, setAdding] = useState(false);
  const [tagging, setTagging] = useState(false);
  const change = (next: Partial<typeof START>) => setFilters((current) => ({ ...current, ...next }));
  // Counts what is applied, so the button matches the books on screen.
  const active = [shown.status, shown.tag, shown.hidden].filter(Boolean).length;
  const filtered = Boolean(shown.q) || active > 0;
  const query = new URLSearchParams({
    q: shown.q,
    status: shown.status,
    tag: shown.tag,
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
        actions={
          <>
            <Button kind="quiet" icon="adjust" onClick={() => setTagging(true)}>
              Edit tags
            </Button>
            <Link className="button" href="/library/import">
              Import from Goodreads
            </Link>
            <Button kind="primary" icon="plus" onClick={() => setAdding(true)}>
              Add a book
            </Button>
          </>
        }
      />
      <Waiting />
      <FilterBar
        label="Find books"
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
            label="Search by title, author or ISBN"
            value={filters.q}
            onChange={(q) => change({ q })}
          />
        }
        end={
          <>
            <SortSwitch value={shown.sort} dir={shown.dir} options={SORT_OPTIONS} onChange={sortBy} />
            <IconSwitch label="View" value={view} options={VIEWS} onChange={setView} />
          </>
        }
      >
        <Field label="Reading status">
          {(control) => (
            <select
              {...control}
              value={filters.status}
              onChange={(event) => change({ status: event.target.value as Status | "" })}
            >
              <option value="">Any status</option>
              {STATUSES.map((status) => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <TagSelect key={tagVersion} value={filters.tag} onChange={(tag) => change({ tag })} />
        <label className="filter-check">
          <input
            type="checkbox"
            checked={filters.hidden}
            onChange={(event) => change({ hidden: event.target.checked })}
          />
          Only hidden books
        </label>
      </FilterBar>
      <Paged<BookPage> path={`/books?${query}`} what="books">
        {({ books }) =>
          books.length ? (
            <ul className={view === "grid" ? "grid" : "list-rows"} aria-label="Books">
              {books.map((book) => (
                <li key={book.id} className="card book-card">
                  <BookCover id={book.id} cover={book.cover} size={view === "grid" ? "small" : "tiny"} />
                  <h2 className="serif">
                    <Link href={`/library/${book.id}`}>{book.title}</Link>
                  </h2>
                  <p className="quiet">{book.author || "Author not recorded"}</p>
                  <p className="row small">
                    <span className="badge">{statusLabel(book.status)}</span>
                    <Stars rating={book.rating} />
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty quiet">
              {filtered
                ? "No books match. Change the search or filters, or choose Clear filters."
                : "Your books will appear here. Add one by hand or import a Goodreads export."}
            </p>
          )
        }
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

export function Stars({ rating }: { rating: number | null }) {
  if (!rating) return null;
  return (
    <span className="stars" role="img" aria-label={`Rated ${rating} of 5`}>
      {"★".repeat(rating)}
      {"☆".repeat(5 - rating)}
    </span>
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
              ? "An import stopped partway. The books that were added are safe."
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
            {count} {count === 1 ? "discovery is" : "discoveries are"} waiting from your books.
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
