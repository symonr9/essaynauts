"use client";

import Link from "next/link";
import { useState } from "react";
import { bookLabel, BookPicker, type PickedBook } from "@/features/library/client/book-picker";
import { WorldLink } from "@/features/worlds/client/art";
import { EssayCreature, Residents } from "@/features/worlds/client/essay-worlds";
import type { EssayWorlds } from "@/features/worlds/shared/worlds";
import { api, messageOf } from "@/ui/api";
import { Button, Message } from "@/ui/controls";
import type { Essay, EssayBook } from "../shared/essays";

interface EssayBooksProps {
  essayId: string;
  books: EssayBook[];
  startedFrom: Essay["startedFrom"];
  readOnly: boolean;
  onChange: (books: EssayBook[]) => void;
  /** Art for these books. Names stay readable without it. */
  worlds: EssayWorlds | null;
  isArtBusy: boolean;
  unlocked: boolean;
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
  const { essayId, books, startedFrom, readOnly, onChange, worlds, isArtBusy, unlocked } = props;
  const [open, setOpen] = useState(() => !remembered.read());
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = books.filter((book) => book.chosen);
  const choose = async (next: PickedBook[]) => {
    setError(null);
    try {
      const saved = await api<{ books: EssayBook[] }>("PUT", `/essays/${essayId}/books`, {
        books: next.map((book) => book.id),
      });
      onChange(saved.books);
    } catch (reason) {
      setError(messageOf(reason));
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
        <strong>Books in this essay</strong> <span className="quiet">({books.length})</span>
      </summary>
      <div className="stack-tight">
        {books.length > 0 && (
          <ul className="row">
            {books.map((book) => {
              const world = worlds?.worlds.find((item) => item.bookId === book.id);
              return (
                <li key={book.id} className="row">
                  {world && <WorldLink world={world} label={`The world of ${book.title}`} />}
                  <span className="badge">
                    <Link href={`/library/${book.id}`}>{bookLabel(book)}</Link>
                    {book.cited && <span className="quiet">cited</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {!worlds && isArtBusy && (
          // Keep the creature's place, so its arrival never moves something the writer is about to press.
          <div className="essay-creature" aria-hidden="true">
            <span className="art-sprite-small" />
          </div>
        )}
        {worlds && (
          <>
            <EssayCreature creature={worlds.creature} unlocked={unlocked} busy={isArtBusy} />
            <Residents worlds={worlds.worlds} except={worlds.creature?.found?.id} />
          </>
        )}
        {startedFrom.map((note) => (
          <p key={note.id} className="small">
            Began from <Link href={`/notes/${note.id}`}>{note.text.slice(0, 80) || "a Note"}</Link>
          </p>
        ))}
        {error && <Message tone="bad">{error}</Message>}
        <div>
          <Button icon="plus" aria-disabled={readOnly} onClick={() => !readOnly && setPicking(true)}>
            {chosen.length ? "Change books" : "Add books"}
          </Button>
        </div>
      </div>
      <BookPicker
        title="Which books is this essay about?"
        open={picking}
        picked={chosen}
        onClose={() => setPicking(false)}
        onPick={(next) => void choose(next)}
      />
    </details>
  );
}
