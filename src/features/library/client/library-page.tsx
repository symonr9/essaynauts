"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ImportSummary } from "@/features/imports/shared/imports";
import { messageOf } from "@/ui/api";
import { useCreate } from "@/ui/use-create";
import { Button, Dialog, Field, Message } from "@/ui/controls";
import { Paged } from "@/ui/paged";
import { useDraft } from "@/ui/use-draft";
import { useKept } from "@/ui/use-kept";
import { useResource } from "@/ui/use-resource";
import {
  type Book,
  type BookPage,
  type DiscoveryPage,
  type Sort,
  SORTS,
  type Status,
  statusLabel,
  STATUSES,
} from "../shared/library";
import { EditionFields, editionValues, NO_EDITION } from "./edition-fields";
import { TagManager, TagSelect } from "./tags";

const START = { q: "", status: "" as Status | "", tag: "", sort: "recent" as Sort, hidden: false };

export function LibraryPage() {
  const [shown, setShown] = useKept("library", START);
  const [filters, setFilters] = useState(shown);
  const [tagVersion, setTagVersion] = useState(0);
  const [adding, setAdding] = useState(false);
  const [tagging, setTagging] = useState(false);
  const change = (next: Partial<typeof START>) => setFilters((current) => ({ ...current, ...next }));
  const filtered = Boolean(shown.q || shown.status || shown.tag || shown.hidden);
  const query = new URLSearchParams({
    q: shown.q,
    status: shown.status,
    tag: shown.tag,
    sort: shown.sort,
    hidden: shown.hidden ? "1" : "",
  });
  return (
    <>
      <div className="row row-between">
        <h1>Library</h1>
        <div className="row">
          <Link className="button" href="/library/import">
            Import from Goodreads
          </Link>
          <Button kind="primary" icon="plus" onClick={() => setAdding(true)}>
            Add a book
          </Button>
        </div>
      </div>
      <Waiting />
      <search>
        <form
          className="panel filters"
          onSubmit={(event) => {
            event.preventDefault();
            setShown(filters);
          }}
        >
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
          <Field label="Sort by">
            {(control) => (
              <select
                {...control}
                value={filters.sort}
                onChange={(event) => change({ sort: event.target.value as Sort })}
              >
                {SORTS.map((sort) => (
                  <option key={sort.value} value={sort.value}>
                    {sort.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <div className="row">
            <label className="row">
              <input
                type="checkbox"
                checked={filters.hidden}
                onChange={(event) => change({ hidden: event.target.checked })}
              />
              Only hidden books
            </label>
            <Button type="submit" icon="search">
              Show books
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
            <Button kind="quiet" onClick={() => setTagging(true)}>
              Edit tags
            </Button>
          </div>
        </form>
      </search>
      <Paged<BookPage> path={`/books?${query}`} what="books">
        {({ books }) =>
          books.length ? (
            <ul className="grid">
              {books.map((book) => (
                <li key={book.id} className="card">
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
                ? "No books match. Change the search, then choose Show books."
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
