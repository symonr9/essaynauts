import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Medium } from "@/features/library/shared/media";
import { describePlace } from "@/features/notes/shared/notes";
import type { Db } from "@/server/db/library";
import { pageOf, readCursor } from "@/server/db/query";
import { book, essayPrompt, note, promptState, savedPrompt, savedPromptBook } from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { CATALOG, type CatalogPrompt, findPrompt, FORMS, type Needs, promptText } from "../shared/catalog";
import {
  type Offer,
  type offerInput,
  type Prompt,
  type PromptBook,
  type PromptQuote,
  type promptRef,
  type SavedPromptPage,
  type saveInput,
  type Selection,
} from "../shared/prompts";

const PAGE_SIZE = 20;
/** Longer passages cannot be taken in beside a question. */
const MAX_QUOTE = 1200;
/** How many earlier prompts a new one should differ from. */
const RECENT = 4;

const listed = { id: book.id, title: book.title, author: book.author, medium: book.medium };

/**
 * A book belongs to a period by the day it was finished, or by the day it was started if it has no finish date. Both
 * ends of the period count. A year or a month alone counts when any of its days could.
 */
const readOn = sql<string | null>`coalesce(${book.finishedOn}, ${book.startedOn})`;

/** The last day that a date can mean. It starts as text, so 2026 comes before every day in 2026. */
const readBy = sql<string | null>`${readOn} || substr('-12-31', length(${readOn}) - 3)`;

const hasQuote = (app: App) => sql`exists (select 1 from ${note} as saved where saved.book_id = ${book.id}
  and saved.owner_id = ${app.ownerId}
  and saved.kind = 'quote' and saved.trashed_at is null)`;

/** The books a selection names. Hidden books never count. A book not yet begun counts when it is chosen by name or has a saved Quote. */
function inSelection(app: App, { bookless, books, period }: Selection) {
  if (bookless) return sql`false`;
  const visible = and(eq(book.ownerId, app.ownerId), isNull(book.hiddenAt));
  if (books.length) return and(visible, inArray(book.id, books));
  if (period) return and(visible, gte(readBy, period.from), lte(readOn, period.to));
  // Readers save words from books they never marked as begun.
  return and(visible, or(ne(book.status, "unread"), hasQuote(app)));
}

/** Short enough to show. The size in bytes comes first, because SQLite knows it without reading a long text. */
const isShort = sql`octet_length(${note.text}) between 1 and ${MAX_QUOTE * 4} and length(${note.text}) <= ${MAX_QUOTE}`;

/** The Quotes a prompt may show: those of its book, or those from no library book. */
const isUsable = (app: App, bookId: string | null) =>
  and(
    eq(note.ownerId, app.ownerId),
    eq(note.kind, "quote"),
    isNull(note.trashedAt),
    bookId ? eq(note.bookId, bookId) : isNull(note.bookId),
    isShort,
  );

/** More than one sentence, judged by the marks that end one. */
const hasSentences = (text: string) => (text.match(/[.!?…]["'”’)]*(?=\s+\S)/g) ?? []).length > 0;

const quoteFields = {
  noteId: note.id,
  // One character more than the limit shows that the Quote grew too long.
  text: sql<string>`substr(${note.text}, 1, ${MAX_QUOTE + 1})`,
  title: book.title,
  attribution: note.attribution,
  chapter: note.chapter,
  page: note.page,
  medium: book.medium,
};

/** A left join leaves every column empty once the Quote is gone. */
type QuoteRow = Record<keyof typeof quoteFields, string | null>;
const asQuote = (row: QuoteRow | null): PromptQuote | null =>
  row?.noteId
    ? {
        noteId: row.noteId,
        text: row.text!.length > MAX_QUOTE ? `${row.text!.slice(0, MAX_QUOTE)}…` : row.text!,
        source: [
          row.title ?? row.attribution,
          describePlace(row.chapter!, row.page!, (row.medium as Medium | null) ?? "book"),
        ]
          .filter(Boolean)
          .join(", "),
      }
    : null;

const present = (prompt: CatalogPrompt, books: PromptBook[], quote: PromptQuote | null): Prompt => ({
  key: prompt.key,
  text: promptText(
    prompt,
    books.map((item) => item.medium),
  ),
  form: FORMS[prompt.form],
  books,
  quote,
});

/** A different starting order for each library, the same every time. */
const shuffled = (ownerId: string, key: string) =>
  createHash("sha256").update(`${ownerId}:${key}`).digest("hex");

/**
 * Draw a book, then a prompt about it. New prompts come first, and among those the kind of thinking asked for least
 * recently. Seen ones return once nothing new is left. Only the selection is read, and a prompt that needs something
 * the book lacks is left out.
 */
export async function offerPrompt(app: App, input: z.output<typeof offerInput>): Promise<Offer> {
  // Only the last step writes, so a large library never holds up a save.
  const { selection } = input;
  const chosen = inSelection(app, selection);
  const wanted = input.prompt ? known(input.prompt) : null;
  const draw = (where: SQL | undefined, first?: SQL) =>
    app.db
      .select(listed)
      .from(book)
      .where(and(chosen, where))
      .orderBy(...(first ? [first] : []), sql`random()`)
      .limit(1)
      .get();
  // The reader's own choice of book stays. Any other draw avoids the book on screen while there is another.
  const isOther = input.not ? sql`${book.id} = ${input.not}` : undefined;
  const needsWords = wanted?.needs === "quote" || wanted?.needs === "sentences";
  const about =
    (input.book && draw(eq(book.id, input.book))) ||
    draw(undefined, needsWords ? sql`${isOther ?? sql`false`}, not ${hasQuote(app)}` : isOther);
  const partner = about && draw(ne(book.id, about.id));
  const countBooks = (where: SQL | undefined) =>
    app.db
      .select({ total: sql<number>`count(*)` })
      .from(book)
      .where(where)
      .get()!.total;
  const isUndated = and(
    eq(book.ownerId, app.ownerId),
    isNull(book.hiddenAt),
    ne(book.status, "unread"),
    isNull(readOn),
  );
  const summary = {
    books: countBooks(chosen),
    undated: selection.period ? countBooks(isUndated) : 0,
  };
  // Chosen books or a period that hold nothing never fall back to words from outside them.
  const isOpen = !selection.books.length && !selection.period;
  // A few Quotes are enough to choose from. Their words are read only after the draw.
  const drawn =
    about || isOpen
      ? app.db
          .select({ id: note.id })
          .from(note)
          .where(isUsable(app, about?.id ?? null))
          .orderBy(sql`random()`)
          .limit(12)
          .all()
          .map(({ id }) => id)
      : [];
  const quotes = drawn.length
    ? app.db
        .select(quoteFields)
        .from(note)
        .leftJoin(book, eq(book.id, note.bookId))
        .where(inArray(note.id, drawn))
        .all()
    : [];
  const long = quotes.find(({ text }) => hasSentences(text));
  const has: Record<Needs, boolean> = {
    // With a book to write about, every prompt is about it.
    nothing: !about && isOpen,
    book: about !== undefined,
    books: partner !== undefined,
    quote: quotes.length > 0,
    sentences: long !== undefined,
  };
  const states = new Map(
    app.db
      .select()
      .from(promptState)
      .where(eq(promptState.ownerId, app.ownerId))
      .all()
      .map((state) => [state.promptKey, state]),
  );
  const suitable = CATALOG.filter((prompt) => has[prompt.needs] && !states.get(prompt.key)?.dismissed);
  const unseen = suitable.filter((prompt) => !states.get(prompt.key));
  const history = [...states.values()]
    .sort((one, two) => two.turn - one.turn)
    .flatMap((state) => findPrompt(state.promptKey) ?? []);
  const recent = history.slice(0, RECENT);
  /** Lower is better. A repeated kind of thinking matters more than a repeated form. */
  const closeness = (prompt: CatalogPrompt) =>
    recent.reduce(
      (total, earlier, age) =>
        total +
        (RECENT - age) * ((earlier.move === prompt.move ? 4 : 0) + (earlier.needs === prompt.needs ? 1 : 0)) +
        (age === 0 && earlier.form === prompt.form ? 1 : 0),
      0,
    );
  // A prompt the reader keeps stays while it suits the new book. Going round again starts with those seen longest ago.
  const pool =
    wanted && suitable.includes(wanted)
      ? [wanted]
      : unseen.length
        ? unseen
        : suitable
            .sort((one, two) => states.get(one.key)!.turn - states.get(two.key)!.turn)
            .slice(0, Math.max(1, Math.ceil(suitable.length / 2)));
  const [next] = pool
    .map((prompt) => ({ prompt, close: closeness(prompt), order: shuffled(app.ownerId, prompt.key) }))
    .sort((one, two) => one.close - two.close || (one.order < two.order ? -1 : 1));
  const aside = CATALOG.filter(({ key, needs }) => has[needs] && states.get(key)?.dismissed).length;
  if (!next) return { prompt: null, aside, ...summary };
  const { prompt } = next;
  await app.write((tx) => {
    const last = tx
      .select({ turn: sql<number>`coalesce(max(${promptState.turn}), 0)` })
      .from(promptState)
      .where(eq(promptState.ownerId, app.ownerId))
      .get()!;
    const turn = last.turn + 1;
    tx.insert(promptState)
      .values({ ownerId: app.ownerId, promptKey: prompt.key, turn, dismissed: false })
      .onConflictDoUpdate({ target: [promptState.ownerId, promptState.promptKey], set: { turn } })
      .run();
  });
  const quote = prompt.needs === "quote" ? quotes[0] : prompt.needs === "sentences" ? long : undefined;
  const books = [about, prompt.needs === "books" ? partner : undefined].filter((item) => item !== undefined);
  return { prompt: present(prompt, books, asQuote(quote ?? null)), aside, ...summary };
}

const known = (key: string): CatalogPrompt => {
  const prompt = findPrompt(key);
  if (!prompt) throw notFound("prompt");
  return prompt;
};

/** Stop offering a prompt, or allow it again. */
export async function setAside(app: App, key: string, dismissed: boolean) {
  known(key);
  return app.write((tx) => {
    tx.insert(promptState)
      .values({ ownerId: app.ownerId, promptKey: key, turn: 0, dismissed })
      .onConflictDoUpdate({ target: [promptState.ownerId, promptState.promptKey], set: { dismissed } })
      .run();
    return { dismissed };
  });
}

/** Allow every prompt again. */
export async function restoreAside(app: App) {
  return app.write((tx) => {
    const { changes } = tx
      .update(promptState)
      .set({ dismissed: false })
      .where(and(eq(promptState.ownerId, app.ownerId), eq(promptState.dismissed, true)))
      .run();
    return { restored: changes };
  });
}

/** A Quote the reader can still open. A prompt goes on without it when it is gone. */
const usableQuote = (app: App, db: Db, noteId: string | null) =>
  noteId
    ? db
        .select({ id: note.id })
        .from(note)
        .where(
          and(
            eq(note.id, noteId),
            eq(note.ownerId, app.ownerId),
            eq(note.kind, "quote"),
            isNull(note.trashedAt),
          ),
        )
        .get()
    : undefined;

/** What each work is, in the order the prompt named them. */
const mediaIn = (books: { id: string; medium: Medium }[], order: string[]): Medium[] =>
  order.flatMap((id) => books.find((item) => item.id === id)?.medium ?? []);

export async function savePrompt(app: App, input: z.output<typeof saveInput>) {
  const prompt = known(input.key);
  return app.write((tx) => {
    const books = input.books.length
      ? tx
          .select({ id: book.id, medium: book.medium })
          .from(book)
          .where(and(eq(book.ownerId, app.ownerId), inArray(book.id, input.books)))
          .all()
      : [];
    if (books.length !== new Set(input.books).size) throw notFound("work");
    const quote = usableQuote(app, tx, input.noteId);
    if (input.noteId && !quote)
      throw new AppError("quote_gone", 409, "That quote was deleted or is in Trash.");
    // Saving the same prompt again, or after a lost reply, keeps the one already there.
    const chosen = [...new Set(input.books)].sort();
    const same = tx
      .select({ id: savedPrompt.id })
      .from(savedPrompt)
      .where(
        and(
          eq(savedPrompt.ownerId, app.ownerId),
          eq(savedPrompt.promptKey, prompt.key),
          quote ? eq(savedPrompt.noteId, quote.id) : isNull(savedPrompt.noteId),
        ),
      )
      .all()
      .find(({ id }) => {
        const linked = tx
          .select({ id: savedPromptBook.bookId })
          .from(savedPromptBook)
          .where(eq(savedPromptBook.promptId, id))
          .all();
        return (
          linked
            .map((item) => item.id)
            .sort()
            .join() === chosen.join()
        );
      });
    if (same) return same;
    const id = randomUUID();
    tx.insert(savedPrompt)
      .values({
        id,
        ownerId: app.ownerId,
        promptKey: prompt.key,
        text: promptText(prompt, mediaIn(books, input.books)),
        noteId: quote?.id ?? null,
        createdAt: app.timestamp(),
      })
      .run();
    for (const { id: bookId } of books) tx.insert(savedPromptBook).values({ promptId: id, bookId }).run();
    return { id };
  });
}

export async function removeSavedPrompt(app: App, id: string) {
  return app.write((tx) => {
    const { changes } = tx
      .delete(savedPrompt)
      .where(and(eq(savedPrompt.id, id), eq(savedPrompt.ownerId, app.ownerId)))
      .run();
    if (!changes) throw notFound("prompt");
    app.audit(tx, "prompt.remove", null);
    return { removed: true };
  });
}

export function listSavedPrompts(app: App, after: string | null): SavedPromptPage {
  const mine = eq(savedPrompt.ownerId, app.ownerId);
  const rows = app.db
    .select({
      id: savedPrompt.id,
      promptKey: savedPrompt.promptKey,
      words: savedPrompt.text,
      createdAt: savedPrompt.createdAt,
      key: savedPrompt.createdAt,
      quote: quoteFields,
    })
    .from(savedPrompt)
    .leftJoin(
      note,
      and(eq(note.id, savedPrompt.noteId), eq(note.ownerId, app.ownerId), isNull(note.trashedAt)),
    )
    .leftJoin(book, eq(book.id, note.bookId))
    .where(and(mine, readCursor(after, savedPrompt.createdAt, savedPrompt.id, true)))
    .orderBy(desc(savedPrompt.createdAt), desc(savedPrompt.id))
    .limit(PAGE_SIZE + 1)
    .all();
  const { items, next } = pageOf(rows, PAGE_SIZE);
  const books = items.length
    ? app.db
        .select({ ...listed, promptId: savedPromptBook.promptId })
        .from(savedPromptBook)
        .innerJoin(book, eq(book.id, savedPromptBook.bookId))
        .where(
          and(
            eq(book.ownerId, app.ownerId),
            isNull(book.hiddenAt),
            inArray(
              savedPromptBook.promptId,
              items.map((item) => item.id),
            ),
          ),
        )
        .orderBy(asc(book.title))
        .all()
    : [];
  return {
    prompts: items.map(({ id, promptKey, words, createdAt, quote }) => {
      const prompt = findPrompt(promptKey);
      return {
        id,
        createdAt,
        key: promptKey,
        // The words stay as they were saved, even if a later version rewrites the prompt.
        text: words,
        form: prompt ? FORMS[prompt.form] : FORMS.question,
        books: books
          .filter((item) => item.promptId === id)
          .map(({ id: bookId, title, author, medium }) => ({ id: bookId, title, author, medium })),
        quote: asQuote(quote),
      };
    }),
    next,
    total: app.db
      .select({ total: sql<number>`count(*)` })
      .from(savedPrompt)
      .where(mine)
      .get()!.total,
  };
}

/**
 * Remember which prompt an essay began from. The Quote may have gone since the prompt was shown, and the essay starts
 * anyway.
 */
export function linkPrompt(
  app: App,
  tx: Db,
  essayId: string,
  input: z.output<typeof promptRef>,
  bookIds: string[],
) {
  const prompt = known(input.key);
  const books = bookIds.length
    ? tx
        .select({ id: book.id, medium: book.medium })
        .from(book)
        .where(and(eq(book.ownerId, app.ownerId), inArray(book.id, bookIds)))
        .all()
    : [];
  tx.insert(essayPrompt)
    .values({
      essayId,
      promptKey: prompt.key,
      text: promptText(prompt, mediaIn(books, bookIds)),
      noteId: usableQuote(app, tx, input.noteId)?.id ?? null,
    })
    .run();
}

/** The prompt an essay began from, with its Quote while that can be opened. */
export function promptOf(app: App, essayId: string): { text: string; quote: PromptQuote | null } | null {
  const row = app.db
    .select({ words: essayPrompt.text, quote: quoteFields })
    .from(essayPrompt)
    .leftJoin(
      note,
      and(
        eq(note.id, essayPrompt.noteId),
        eq(note.ownerId, app.ownerId),
        isNull(note.trashedAt),
        isNotNull(note.text),
      ),
    )
    .leftJoin(book, eq(book.id, note.bookId))
    .where(eq(essayPrompt.essayId, essayId))
    .get();
  return row ? { text: row.words, quote: asQuote(row.quote) } : null;
}
