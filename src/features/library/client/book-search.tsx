"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Found, FoundPage } from "@/features/lookup/shared/lookup";
import { api, ApiError, messageOf } from "@/ui/api";
import { Button, Field } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { cleanIsbn, isIsbn } from "../shared/library";
import { FoundCover } from "./cover";

type Shown =
  | { state: "idle" }
  | { state: "busy" }
  | { state: "done"; page: FoundPage; isbn: string | null }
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
  useEffect(() => () => running.current?.abort(), []);
  const search = async () => {
    const asked = text.trim();
    setEmpty(!asked);
    if (!asked) return;
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    setShown({ state: "busy" });
    const isbn = isIsbn(cleanIsbn(asked)) ? cleanIsbn(asked) : null;
    try {
      const page = await api<FoundPage>(
        "GET",
        `/lookup/books?q=${encodeURIComponent(asked)}`,
        undefined,
        controller.signal,
      );
      if (running.current === controller) setShown({ state: "done", page, isbn });
    } catch (reason) {
      // A newer search from this page answers instead, so this one says nothing.
      if (running.current !== controller || controller.signal.aborted) return;
      running.current = null;
      // Another tab searched since. Nothing here is waiting any more.
      if (reason instanceof ApiError && reason.code === "lookup_replaced") setShown({ state: "idle" });
      else setShown({ state: "failed", message: messageOf(reason) });
    }
  };
  const results = shown.state === "done" ? shown.page.results : [];
  return (
    <div className="stack-tight">
      <search>
        <form
          className="row row-end"
          onSubmit={(event) => {
            event.preventDefault();
            void search();
          }}
        >
          <Field
            label="Search Open Library by title, author or ISBN"
            error={empty ? "Type a title, an author or an ISBN." : null}
          >
            {(control) => (
              <input
                {...control}
                type="search"
                maxLength={200}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="search"
                data-autofocus=""
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  setEmpty(false);
                }}
              />
            )}
          </Field>
          {/* Stays available while a search runs, so a typo can be fixed. The newer search replaces the older. */}
          <Button type="submit" icon="search">
            Search
          </Button>
        </form>
      </search>
      <div role="status" className="found-status">
        {shown.state === "busy" && <p className="small quiet">Searching Open Library…</p>}
        {shown.state === "done" && <p className="small quiet">{summary(shown.page)}</p>}
        {shown.state === "failed" && (
          <div className="message" data-tone="bad">
            <Icon name="warn" />
            <div>{shown.message}</div>
          </div>
        )}
      </div>
      {results.length > 0 && shown.state === "done" && (
        <>
          <ul className="found-grid" role="list" aria-label="Search results">
            {results.map((found) => (
              <li key={found.key} className="found-card">
                <button
                  type="button"
                  className="found-choose"
                  aria-pressed={found.key === chosen}
                  onClick={() => onChoose(found, shown.isbn)}
                >
                  <FoundCover coverId={found.coverId} />
                  <span className="visually-hidden">Choose </span>
                  <strong className="found-title">{found.title}</strong>
                  {found.authors.length > 0 && (
                    <span className="found-authors">
                      <span className="visually-hidden">by </span>
                      {found.authors.join(", ")}
                    </span>
                  )}
                  {found.year !== null && <span className="small quiet">First published {found.year}</span>}
                  {found.key === chosen && (
                    // aria-pressed already says this to screen readers.
                    <span className="found-chosen-mark small" aria-hidden="true">
                      <Icon name="check" />
                      Chosen
                    </span>
                  )}
                </button>
                {found.inLibrary &&
                  (found.inLibrary.hidden ? (
                    <span className="badge">Hidden from your library</span>
                  ) : (
                    <Link
                      className="badge"
                      href={`/library/${found.inLibrary.id}`}
                      // Starts with the visible words and says which book, as several results can be in the library.
                      aria-label={`In your library: ${found.title}`}
                    >
                      In your library
                    </Link>
                  ))}
              </li>
            ))}
          </ul>
          <p className="small quiet">Results from Open Library</p>
        </>
      )}
    </div>
  );
}

function summary({ total, results }: FoundPage): string {
  if (!results.length) return "No books match. Try fewer words, or add the book by hand.";
  if (total > results.length) {
    return `Showing ${results.length} of ${count.format(total)} books. Add an author or ISBN to narrow the search.`;
  }
  return results.length === 1 ? "1 book found." : `${results.length} books found.`;
}
