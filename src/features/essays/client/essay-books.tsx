"use client";

import { BookPicker, type PickedBook } from "@/features/library/client/book-picker";
import { api, ApiError, messageOf } from "@/ui/api";
import type { Essay, EssayBook } from "../shared/essays";

interface EssayBooksProps {
  essayId: string;
  books: EssayBook[];
  open: boolean;
  onClose: () => void;
  onChange: (books: EssayBook[]) => void;
  /** Says what went wrong beside the text, because this window has closed by then. */
  onProblem: (text: string) => void;
}

/** Choose the works that an essay is about. */
export function EssayBooks({ essayId, books, open, onClose, onChange, onProblem }: EssayBooksProps) {
  const choose = async (next: PickedBook[]) => {
    try {
      const saved = await api<{ books: EssayBook[] }>("PUT", `/essays/${essayId}/books`, {
        books: next.map((book) => book.id),
      });
      onChange(saved.books);
    } catch (reason) {
      if (!(reason instanceof ApiError && reason.code === "not_found")) return onProblem(messageOf(reason));
      await api<Essay>("GET", `/essays/${essayId}`).then(
        (now) => {
          // One of them was merged into another in the meantime.
          onChange(now.books);
          onProblem("Your library changed, so these works weren’t saved. Choose them again.");
        },
        () => onProblem(messageOf(reason)),
      );
    }
  };
  return (
    <BookPicker
      title="What is this essay about?"
      open={open}
      picked={books.filter((book) => book.chosen)}
      onClose={onClose}
      onPick={(next) => void choose(next)}
    />
  );
}
