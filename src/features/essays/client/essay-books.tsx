"use client";

import Link from "next/link";
import { useState } from "react";
import { bookLabel, BookPicker, type PickedBook } from "@/features/library/client/book-picker";
import { Globe, Portrait, Unshaped, WorldLink } from "@/features/worlds/client/art";
import { BookCover } from "@/features/library/client/cover";
import { type EssayWorlds, shownName } from "@/features/worlds/shared/worlds";
import { api, ApiError, messageOf } from "@/ui/api";
import { Button, Message } from "@/ui/controls";
import { useProblem } from "@/ui/use-problem";
import type { Essay, EssayBook } from "../shared/essays";

interface EssayBooksProps {
  essayId: string;
  books: EssayBook[];
  startedFrom: Essay["startedFrom"];
  readOnly: boolean;
  onChange: (books: EssayBook[]) => void;
  /** Art for these books. Names stay readable without it. */
  worlds: EssayWorlds | null;
  /** Shows a failure that arrives after this list has closed. */
  onLate: (text: string) => void;
}

/** Whether the header is folded, remembered in this browser. It says nothing about the books. */
const FOLDED = "essaynauts-essay-books-folded";
const remembered = {
  read() {
    try {
      return localStorage.getItem(FOLDED) === "yes";
    } catch {
      return false;
    }
  },
  write(folded: boolean) {
    try {
      localStorage.setItem(FOLDED, folded ? "yes" : "no");
    } catch {
      // The browser refuses storage. The header still folds for this visit.
    }
  },
};

/** The books this essay is about. Each one appears once, whether it was chosen, cited or both. */
export function EssayBooks(props: EssayBooksProps) {
  const { essayId, books, startedFrom, readOnly, onChange, worlds, onLate } = props;
  const [open, setOpen] = useState(() => !remembered.read());
  const [picking, setPicking] = useState(false);
  const [error, setError] = useProblem(onLate);
  const chosen = books.filter((book) => book.chosen);
  const choose = async (next: PickedBook[]) => {
    setError(null);
    try {
      const saved = await api<{ books: EssayBook[] }>("PUT", `/essays/${essayId}/books`, {
        books: next.map((book) => book.id),
      });
      onChange(saved.books);
    } catch (reason) {
      if (!(reason instanceof ApiError && reason.code === "not_found")) return setError(messageOf(reason));
      await api<Essay>("GET", `/essays/${essayId}`).then(
        (now) => {
          // One of them was merged into another in the meantime.
          onChange(now.books);
          setError("Your library changed, so these works weren’t saved. Choose them again.");
        },
        () => setError(messageOf(reason)),
      );
    }
  };
  return (
    <details
      className="card essay-books"
      open={open}
      onToggle={({ target, currentTarget }) => {
        // React passes on the list of residents folding inside this one.
        if (target !== currentTarget) return;
        setOpen(currentTarget.open);
        remembered.write(!currentTarget.open);
      }}
    >
      <summary>
        <strong>Works in this essay</strong> <span className="quiet">({books.length})</span>
      </summary>
      <div className="stack-tight">
        <div className="row line-end">
          {books.length === 0 ? (
            <p className="small quiet">No works yet.</p>
          ) : (
            <ul className="row">
              {books.map((book) => {
                const world = worlds?.worlds.find((item) => item.bookId === book.id);
                return (
                  <li key={book.id} className="row">
                    {world && <WorldLink world={world} label={`The world of ${book.title}`} />}
                    {book.cover !== undefined && (
                      <BookCover
                        id={book.id}
                        cover={book.cover}
                        crop={book.coverCrop ?? null}
                        size="tiny"
                        medium={book.medium}
                      />
                    )}
                    <span className="badge">
                      <Link href={`/library/${book.id}`}>{bookLabel(book)}</Link>
                      {book.cited && <span className="quiet">cited</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <Button
            icon={chosen.length ? "edit" : "plus"}
            iconOnly={chosen.length ? "Change works" : "Add works"}
            aria-disabled={readOnly}
            onClick={() => !readOnly && setPicking(true)}
          />
        </div>
        {startedFrom.map((note) => (
          <p key={note.id} className="small">
            Started from <Link href={`/notes/${note.id}`}>{note.text.slice(0, 80) || "a note"}</Link>
          </p>
        ))}
        {error && <Message tone="bad">{error}</Message>}
      </div>
      <BookPicker
        title="What is this essay about?"
        open={picking}
        picked={chosen}
        onClose={() => setPicking(false)}
        onPick={(next) => void choose(next)}
      />
    </details>
  );
}

interface EssayPillProps {
  books: EssayBook[];
  worlds: EssayWorlds | null;
  isArtBusy: boolean;
  unlocked: boolean;
  onOpen: () => void;
}

/** How many worlds the header shows before it counts the rest. */
const SHOWN = 3;

/** The essay's worlds and Fauna in small, for the header. The names are its accessible name. */
export function EssayPill({ books, worlds, isArtBusy, unlocked, onOpen }: EssayPillProps) {
  if (!books.length) return null;
  const creature = worlds?.creature;
  const fauna = creature?.found
    ? `Fauna: ${shownName(creature.found)}`
    : creature
      ? unlocked
        ? "Fauna: on its way"
        : "Fauna: not found yet"
      : null;
  // Say where it leads as well as what it shows.
  const label = [`Open Properties. Works: ${books.map((book) => book.title).join(", ")}`, fauna]
    .filter(Boolean)
    .join(". ");
  const rest = books.length - SHOWN;
  return (
    <button type="button" className="button essay-pill" aria-label={label} data-tip={label} onClick={onOpen}>
      {books.slice(0, SHOWN).map((book) => {
        const world = worlds?.worlds.find((item) => item.bookId === book.id);
        // Until the art arrives, or where it is off, each book keeps an empty place of the same size.
        return world ? (
          <Globe
            key={book.id}
            recipe={world.recipe}
            isForming={world.isForming}
            stage={world.stage}
            influence={world.influence}
            moons={world.moons}
          />
        ) : (
          <span key={book.id} className="art-missing art-globe-small" aria-hidden="true" />
        );
      })}
      {rest > 0 && <span aria-hidden="true">+{rest}</span>}
      {creature ? (
        creature.found ? (
          <Portrait specimen={creature.found} />
        ) : (
          <Unshaped />
        )
      ) : (
        isArtBusy && <span className="art-missing art-sprite-small" aria-hidden="true" />
      )}
    </button>
  );
}
