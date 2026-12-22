"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Found, FoundPage } from "@/features/lookup/shared/lookup";
import { api, ApiError, messageOf } from "@/ui/api";
import { Button } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { SearchBox } from "@/ui/search-box";
import { cleanIsbn, isIsbn } from "../shared/library";
import { FoundCover } from "./cover";

type Shown =
  | { state: "idle" }
  | { state: "busy" }
  | {
      state: "done";
      asked: string;
      isbn: string | null;
      total: number;
      results: Found[];
      next: number | null;
      /** What went wrong with the last page asked for, or that it is on its way. */
      more: "busy" | { message: string } | null;
    }
  | { state: "failed"; message: string };

const count = new Intl.NumberFormat("en");

interface BookSearchProps {
  /** The work already chosen, so its card shows as pressed. */
  chosen: string | null;
  /** Fill the form from a result. The ISBN is set when the reader searched for one. */
  onChoose: (found: Found, isbn: string | null) => void;
}

/** Search Open Library when the reader asks. Nothing is sent while they type. */
export function BookSearch({ chosen, onChoose }: BookSearchProps) {
  const [text, setText] = useState("");
  const [shown, setShown] = useState<Shown>({ state: "idle" });
  const [empty, setEmpty] = useState(false);
  const running = useRef<AbortController | null>(null);
  const list = useRef<HTMLUListElement>(null);
  /** The first card of a page that just arrived. It takes focus once it is drawn. */
  const arrived = useRef<string | null>(null);
  useEffect(() => () => running.current?.abort(), []);
  useEffect(() => {
    if (!arrived.current) return;
    list.current?.querySelector<HTMLElement>(`[data-work="${arrived.current}"]`)?.focus();
    arrived.current = null;
  });
  const ask = (asked: string, page: number) => {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    const address = `/lookup/books?q=${encodeURIComponent(asked)}${page > 1 ? `&page=${page}` : ""}`;
    return { controller, reply: api<FoundPage>("GET", address, undefined, controller.signal) };
  };
  const search = async () => {
    const asked = text.trim();
    setEmpty(!asked);
    if (!asked) return;
    const { controller, reply } = ask(asked, 1);
    setShown({ state: "busy" });
    const isbn = isIsbn(cleanIsbn(asked)) ? cleanIsbn(asked) : null;
    try {
      const page = await reply;
      if (running.current === controller) setShown({ state: "done", asked, isbn, ...page, more: null });
    } catch (reason) {
      // A newer search from this page answers instead, so this one says nothing.
      if (running.current !== controller || controller.signal.aborted) return;
      running.current = null;
      // Another tab searched since. Nothing here is waiting any more.
      if (reason instanceof ApiError && reason.code === "lookup_replaced") setShown({ state: "idle" });
      else setShown({ state: "failed", message: messageOf(reason) });
    }
  };
  const loadMore = async () => {
    if (shown.state !== "done" || shown.next === null || shown.more === "busy") return;
    const { controller, reply } = ask(shown.asked, shown.next);
    setShown({ ...shown, more: "busy" });
    try {
      const page = await reply;
      if (running.current !== controller) return;
      // Open Library can name a book again on a later page.
      const seen = new Set(shown.results.map((found) => found.key));
      const added = page.results.filter((found) => !seen.has(found.key));
      arrived.current = added[0]?.key ?? null;
      setShown({ ...shown, results: [...shown.results, ...added], next: page.next, more: null });
    } catch (reason) {
      if (running.current !== controller || controller.signal.aborted) return;
      setShown({ ...shown, more: { message: messageOf(reason) } });
    }
  };
  const results = shown.state === "done" ? shown.results : [];
  return (
    <div className="stack-tight">
      <search>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void search();
          }}
        >
          {/* Stays available while a search runs, so a typo can be fixed. The newer search replaces the older. */}
          <SearchBox
            wide
            first
            label="Search Open Library by title, author or ISBN"
            placeholder="Search Open Library by title, author or ISBN"
            error={empty ? "Type a title, an author or an ISBN." : null}
            value={text}
            onChange={(value) => {
              setText(value);
              setEmpty(false);
            }}
          />
        </form>
      </search>
      <div role="status" className="found-status">
        {shown.state === "busy" && <p className="small quiet">Searching Open Library…</p>}
        {shown.state === "done" && <p className="small quiet">{summary(shown)}</p>}
        {shown.state === "failed" && (
          <div className="message" data-tone="bad">
            <Icon name="warn" />
            <div>{shown.message}</div>
          </div>
        )}
      </div>
      {results.length > 0 && shown.state === "done" && (
        <div className="found-scroll">
          <ul className="found-grid" role="list" aria-label="Search results" ref={list}>
            {results.map((found) => (
              <li key={found.key} className="found-card">
                <button
                  type="button"
                  className="found-choose"
                  data-work={found.key}
                  aria-pressed={found.key === chosen}
                  onClick={() => onChoose(found, shown.isbn)}
                >
                  <FoundCover coverId={found.coverId} />
                  <span className="visually-hidden">Choose </span>
                  <strong className="found-title">{found.title}</strong>
                  <span className="found-authors">
                    {found.authors.length > 0 && <span className="visually-hidden">by </span>}
                    {found.authors.join(", ")}
                  </span>
                  <span className="found-year">
                    {found.year !== null && <span className="visually-hidden">First published </span>}
                    {found.year}
                  </span>
                  {found.key === chosen && (
                    // aria-pressed already says this to screen readers.
                    <span className="found-mark" aria-hidden="true">
                      <Icon name="check" />
                    </span>
                  )}
                </button>
                {found.inLibrary &&
                  (found.inLibrary.hidden ? (
                    <span className="badge found-owned">Hidden</span>
                  ) : (
                    <Link
                      className="badge found-owned"
                      href={`/library/${found.inLibrary.id}`}
                      // Starts with the visible words and says which book, as several results can be in the library.
                      aria-label={`In library: ${found.title}`}
                    >
                      In library
                    </Link>
                  ))}
              </li>
            ))}
          </ul>
          {shown.next !== null && (
            <div className="found-more">
              {shown.more !== null && shown.more !== "busy" && (
                <p className="small" role="alert">
                  {shown.more.message}
                </p>
              )}
              <Button busy={shown.more === "busy"} onClick={() => void loadMore()}>
                Load more
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function summary({ total, results, next }: Pick<FoundPage, "total" | "results" | "next">): string {
  if (!results.length) return "No books match. Try fewer words, or add the book by hand.";
  if (next !== null) return `Showing ${results.length} of ${count.format(total)} books.`;
  return results.length === 1 ? "1 book found." : `${results.length} books found.`;
}
