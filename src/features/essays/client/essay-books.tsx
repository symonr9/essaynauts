"use client";

import Link from "next/link";
import { useState } from "react";
import { bookLabel, BookPicker, type PickedBook } from "@/features/library/client/book-picker";
import { api, messageOf } from "@/ui/api";
import { Button, Message } from "@/ui/controls";
import type { Essay, EssayBook } from "../shared/essays";

interface EssayBooksProps {
  essayId: string;
  books: EssayBook[];
  startedFrom: Essay["startedFrom"];
  readOnly: boolean;
  onChange: (books: EssayBook[]) => void;
}

/** The books this essay is about. Each one appears once, whether it was chosen, cited or both. */
export function EssayBooks({ essayId, books, startedFrom, readOnly, onChange }: EssayBooksProps) {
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
    <details className="card essay-books" open>
      <summary>
        <strong>Books in this essay</strong> <span className="quiet">({books.length})</span>
      </summary>
      <div className="stack-tight">
        {books.length > 0 && (
          <ul className="row">
            {books.map((book) => (
              <li key={book.id} className="badge">
                <Link href={`/library/${book.id}`}>{bookLabel(book)}</Link>
                {book.cited && <span className="quiet">cited</span>}
              </li>
            ))}
          </ul>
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
