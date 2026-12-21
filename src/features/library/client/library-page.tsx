"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import type { ImportSummary } from "@/features/imports/shared/imports";
import { messageOf } from "@/ui/api";
import { useCreate } from "@/ui/use-create";
import { Button, Dialog, Field, Message } from "@/ui/controls";
import { FilterBar } from "@/ui/filter-bar";
import { PageHeader } from "@/features/help/client/page-header";
import { Paged } from "@/ui/paged";
import { IconSwitch, type SwitchOption } from "@/ui/switch";
import { useDraft } from "@/ui/use-draft";
import { useKept } from "@/ui/use-kept";
import { useResource } from "@/ui/use-resource";
import {
  type Book,
  type BookPage,
  type DiscoveryPage,
  type Sort,
  type Status,
  statusLabel,
  STATUSES,
} from "../shared/library";
import { EditionFields, editionValues, NO_EDITION } from "./edition-fields";
import { TagManager, TagSelect } from "./tags";

const START = { q: "", status: "" as Status | "", tag: "", sort: "recent" as Sort, hidden: false };

const SORT_OPTIONS = [
  { value: "recent", label: "Recently changed", icon: "clock" },
  { value: "title", label: "Title A to Z", icon: "a-z" },
  { value: "author", label: "Author A to Z", icon: "author" },
  { value: "rating", label: "Highest rated", icon: "star" },
] as const satisfies readonly SwitchOption<Sort>[];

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
    hidden: shown.hidden ? "1" : "",
  });
  /** Sorting is not filtering: it applies at once and keeps unapplied filter changes as they are. */
  const sortBy = (sort: Sort) => {
    change({ sort });
    setShown({ ...shown, sort });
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
                const cleared = { ...START, sort: shown.sort };
                setFilters(cleared);
                setShown(cleared);
              }
            : undefined
        }
        search={
          <Field label="Title, author or ISBN">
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
        }
        end={
          <>
            <IconSwitch label="Sort" value={shown.sort} options={SORT_OPTIONS} onChange={sortBy} />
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

function AddBook({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog title="Add a book" open={open} onClose={onClose}>
      <AddBookForm onClose={onClose} />
    </Dialog>
  );
}

const NEW_BOOK = { title: "", author: "", status: "unread" as Status, description: "", edition: NO_EDITION };

function AddBookForm({ onClose }: { onClose: () => void }) {
  const create = useCreate("book:new");
  const router = useRouter();
  const draft = useDraft("book:new", NEW_BOOK);
  const { title, author, status, description, edition } = draft.value;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<typeof NEW_BOOK>) => !busy && draft.set(change);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const book = await create<Book>("/books", { ...draft.value, edition: editionValues(edition) });
      draft.clear();
      router.push(`/library/${book.id}`);
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void save();
      }}
    >
      {draft.restored && <Message>This is what you typed earlier. It is not saved yet.</Message>}
      <Field label="Title (required)">
        {(control) => (
          <input
            {...control}
            required
            maxLength={500}
            autoComplete="off"
            value={title}
            onChange={(event) => set({ title: event.target.value })}
          />
        )}
      </Field>
      <Field label="Author">
        {(control) => (
          <input
            {...control}
            maxLength={300}
            autoComplete="off"
            value={author}
            onChange={(event) => set({ author: event.target.value })}
          />
        )}
      </Field>
      <Field label="Reading status">
        {(control) => (
          <select
            {...control}
            value={status}
            onChange={(event) => set({ status: event.target.value as Status })}
          >
            {STATUSES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field
        label="What it is about"
        hint="A place, an idea or an image. Its world takes shape from this when you add the book."
      >
        {(control) => (
          <textarea
            {...control}
            rows={2}
            maxLength={5000}
            value={description}
            onChange={(event) => set({ description: event.target.value })}
          />
        )}
      </Field>
      <details>
        <summary>Edition details</summary>
        <EditionFields value={edition} onChange={(next) => set({ edition: next })} />
      </details>
      <p className="small quiet">Only the title is needed. You can fill in the rest at any time.</p>
      {error && <Message tone="bad">{error}</Message>}
      <div className="row">
        <Button type="submit" kind="primary" busy={busy}>
          Add book
        </Button>
        <Button
          onClick={() => {
            draft.clear();
            onClose();
          }}
        >
          {draft.dirty ? "Discard" : "Cancel"}
        </Button>
      </div>
    </form>
  );
}
