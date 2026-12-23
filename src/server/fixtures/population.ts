import "server-only";
import { createEssay, saveEssay } from "@/features/essays/server/essays";
import { createInput, saveInput } from "@/features/essays/shared/essays";
import { createBook } from "@/features/library/server/books";
import { bookInput } from "@/features/library/shared/library";
import { createNote } from "@/features/notes/server/notes";
import { noteInput } from "@/features/notes/shared/notes";
import type { App } from "../platform/app";

const PLACES = ["harbor", "garden", "archive", "mountain", "railway", "orchard", "desert", "river"];
const STATUSES = ["finished", "reading", "unread"] as const;
const LINES = [
  "Nobody asked who had lit the lamp.",
  "She kept the letter and said that she had lost it.",
  "He waited at the gate until the others had gone.",
  "The map was right, and the road had moved.",
];

/** Add synthetic books, Quotes and essays through the same operations a reader uses. */
export async function populate(app: App, size: { books: number; essays: number }): Promise<void> {
  const books: string[] = [];
  for (let at = 0; at < size.books; at++) {
    const place = PLACES[at % PLACES.length]!;
    const { id } = await createBook(
      app,
      bookInput.parse({
        title: `The ${place[0]!.toUpperCase()}${place.slice(1)} Ledger${at < PLACES.length ? "" : ` ${at}`}`,
        author: ["R. Moss", "J. Finch", "A. Vale"][at % 3],
        status: STATUSES[at % STATUSES.length],
        description: `A story about a ${place} and the people who keep it.`,
      }),
    );
    books.push(id);
    const text = LINES[at % LINES.length]!;
    await createNote(app, noteInput.parse({ kind: "quote", text, bookId: id, page: String(at + 1) }));
  }
  for (let at = 0; at < size.essays; at++) {
    const title = `Who keeps the ${PLACES[at % PLACES.length]}${at < PLACES.length ? "" : ` ${at}`}`;
    const made = await createEssay(app, createInput.parse({ title, books: [books[at % books.length]] }));
    const text = Array.from({ length: 70 }, (_, line) => LINES[(at + line) % LINES.length]).join(" ");
    const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] };
    await saveEssay(
      app,
      made.id,
      saveInput.parse({
        operationId: `fixture-${made.id}`,
        baseRevision: made.revision,
        tab: "fixture-tab",
        title,
        document: { v: 1, mode: "visual", content },
        // Every other essay has met its creature, so a reader can also see one still hiding.
        action: at % 2 ? undefined : "unlock",
      }),
    );
  }
}
