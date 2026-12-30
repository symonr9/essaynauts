"use client";

import { useEffect, useRef, useState } from "react";
import { useSettings } from "@/features/settings/client/settings-context";
import type { Found, FoundDetails, FoundPage, Searched } from "@/features/lookup/shared/lookup";
import { api, ApiError, apiFile, messageOf } from "@/ui/api";
import { Button, Message } from "@/ui/controls";
import { useCreate } from "@/ui/use-create";
import { fillDetails, fillFrom, NO_FACTS } from "../shared/fill";
import type { Book } from "../shared/library";
import type { PickedBook } from "./book-picker";
import { FoundCover, noteCoverMissed, saveCover } from "./cover";
import { editionValues, NO_EDITION } from "./edition-fields";

const KINDS: { medium: Searched; label: string; plural: string }[] = [
  { medium: "book", label: "Book", plural: "books" },
  { medium: "film", label: "Movie", plural: "movies" },
  { medium: "show", label: "TV show", plural: "TV shows" },
  { medium: "talk", label: "Podcast", plural: "podcasts" },
  { medium: "game", label: "Game", plural: "games" },
];
const MOST = 5;
const NEW = { facts: NO_FACTS, tags: [], from: { facts: {}, tags: [] } };
const number = (text: string) => (text.trim() ? Number(text) : null);

type Shown =
  { state: "idle" | "busy" } | { state: "done"; results: Found[] } | { state: "failed"; message: string };

interface SuggestionsProps {
  /** The title to look for. */
  text: string;
  /** The reader looked for it in the library, which has nothing like it. */
  isMissing?: boolean;
  onPick: (book: PickedBook) => void;
}

/** Works to add. Nothing is asked online until the reader says what it is. */
export function Suggestions({ text, isMissing, onPick }: SuggestionsProps) {
  const { settings } = useSettings();
  const create = useCreate();
  const [medium, setMedium] = useState<Searched | null>(null);
  const [shown, setShown] = useState<Shown>({ state: "idle" });
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef<AbortController | null>(null);
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
      running.current?.abort();
    };
  }, []);

  const look = async (kind: Searched) => {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    setMedium(kind);
    setError(null);
    setShown({ state: "busy" });
    try {
      const query = new URLSearchParams({ q: text.trim().slice(0, 200), medium: kind });
      const { results } = await api<FoundPage>("GET", `/lookup/books?${query}`, undefined, controller.signal);
      if (!controller.signal.aborted) setShown({ state: "done", results: results.slice(0, MOST) });
    } catch (reason) {
      if (controller.signal.aborted) return;
      // Another tab searched since, so this one can ask again.
      if (reason instanceof ApiError && reason.code === "lookup_replaced") setShown({ state: "idle" });
      else setShown({ state: "failed", message: messageOf(reason) });
    }
  };
  const add = async (found: Found, kind: Searched) => {
    // A hidden one is still the same work, and its Notes can be added.
    if (found.inLibrary)
      return onPick({
        ...{ id: found.inLibrary.id, title: found.title },
        ...{ author: found.authors.join(", "), medium: kind },
      });
    setAdding(found.key);
    setError(null);
    try {
      // Without its details it can still be added, and its page can fill them in.
      const details = await api<FoundDetails>(
        "GET",
        `/lookup/details?work=${encodeURIComponent(found.key)}`,
      ).catch(() => null);
      const named = fillFrom(NEW, found, null);
      const { facts, tags } = details ? fillDetails(named, details) : named;
      const { isbn, binding, publisher, year, pages, language } = facts;
      const book = await create<Book>("/books", {
        medium: kind,
        facts: details?.facts ?? (kind === "talk" ? { kind: "podcast" } : {}),
        title: facts.title,
        author: facts.author,
        description: facts.description,
        genre: facts.genre,
        series: facts.series,
        seriesPlace: facts.series ? number(facts.seriesPlace) : null,
        firstYear: number(facts.firstYear),
        tags,
        edition: editionValues(
          kind === "book" ? { ...NO_EDITION, isbn, binding, publisher, year, pages, language } : NO_EDITION,
        ),
        lookupKey: found.key,
      });
      const coverId = found.coverId ?? details?.covers?.[0] ?? null;
      if (coverId !== null)
        await api("POST", `/books/${book.id}/cover/lookup`, { coverId }).catch(() =>
          noteCoverMissed(book.id),
        );
      else if (details?.picture)
        await apiFile("GET", `/lookup/article/pictures/${details.picture}`)
          .then((picture) => saveCover(book.id, picture, { fromPage: true }))
          .catch(() => noteCoverMissed(book.id));
      // Whoever closed the window meanwhile did not pick it. It is in the library.
      if (isHere.current)
        onPick({ id: book.id, title: book.title, author: book.author, medium: book.medium });
    } catch (reason) {
      setError(messageOf(reason));
      setAdding(null);
    }
  };
  const plural = KINDS.find((kind) => kind.medium === medium)?.plural;
  if (!settings.bookSearch)
    return isMissing ? <p className="quiet">No results. Try different words.</p> : null;
  return (
    <div className="stack-tight suggestions">
      <div className="suggest-kinds" role="group" aria-labelledby="suggest-kind">
        <p id="suggest-kind" className="small quiet">
          {isMissing ? "Not in your library. Look online:" : `Look online for “${text}”:`}
        </p>
        {KINDS.map((kind) => (
          <Button
            key={kind.medium}
            aria-pressed={kind.medium === medium}
            disabled={adding !== null}
            onClick={() => void look(kind.medium)}
          >
            {kind.label}
          </Button>
        ))}
      </div>
      <div role="status" className="small quiet">
        {shown.state === "busy" && `Looking for ${plural}…`}
        {shown.state === "done" && !shown.results.length && `No ${plural} found. Try fewer words.`}
        {adding !== null && "Adding it to your library…"}
      </div>
      {shown.state === "failed" && <Message tone="bad">{shown.message}</Message>}
      {error && <Message tone="bad">{error}</Message>}
      {shown.state === "done" && shown.results.length > 0 && (
        <ul className="stack-tight pick-list" aria-label={`Suggested ${plural}`}>
          {shown.results.map((found) => (
            <li key={found.key}>
              <Button
                className="button-wide"
                busy={adding === found.key}
                disabled={adding !== null && adding !== found.key}
                onClick={() => void add(found, medium!)}
              >
                <FoundCover coverId={found.coverId} size="tiny" medium={medium!} />
                <span>
                  <span className="visually-hidden">Add </span>
                  {found.title}
                  <span className="small quiet">
                    {[found.authors.join(", ") || found.note, found.year]
                      .filter(Boolean)
                      .map((detail) => ` · ${detail}`)}
                    {found.inLibrary &&
                      (found.inLibrary.hidden ? " · Hidden in your library" : " · In your library")}
                    {found.isAlike && " · Your library has one with this title"}
                  </span>
                </span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
