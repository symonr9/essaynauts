import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { describePlace } from "@/features/notes/shared/notes";
import type { Db } from "@/server/db/library";
import { pageOf, readCursor } from "@/server/db/query";
import { book, essayPrompt, note, promptState, savedPrompt, savedPromptBook } from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { CATALOG, type CatalogPrompt, findPrompt, FORMS, type Needs } from "../shared/catalog";
import {
  MAX_BOOKS,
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

const listed = { id: book.id, title: book.title, author: book.author };

/**
 * A book belongs to a period by the day it was finished, or by the day it was started if it has no finish date. Both
 * ends of the period count.
 */
const readOn = sql<string | null>`coalesce(${book.finishedOn}, ${book.startedOn})`;

/** The books a selection names. Hidden books never count. A book not yet begun counts when it is chosen by name or has a saved Quote. */
function inSelection(app: App, { books, period }: Selection) {
  const visible = and(eq(book.ownerId, app.ownerId), isNull(book.hiddenAt));
  if (books.length) return and(visible, inArray(book.id, books));
  if (period) return and(visible, gte(readOn, period.from), lte(readOn, period.to));
  // Readers save words from books they never marked as begun.
  const quoted = sql`exists (select 1 from ${note} as saved where saved.book_id = ${book.id}
    and saved.kind = 'quote' and saved.trashed_at is null)`;
  return and(visible, or(ne(book.status, "unread"), quoted));
}

const quotesOf = (app: App, selection: Selection) => {
  const isChosen = selection.books.length > 0 || selection.period !== null;
  return and(
    eq(note.ownerId, app.ownerId),
    eq(note.kind, "quote"),
    isNull(note.trashedAt),
    sql`length(${note.text}) between 1 and ${MAX_QUOTE}`,
    // With no selection, Quotes that are not from a library book count as well.
    or(inSelection(app, selection), isChosen ? undefined : isNull(note.bookId)),
  );
};

/** More than one sentence, judged by the marks that end one. */
const hasSentences = (text: string) => (text.match(/[.!?…]["'”’)]*(?=\s+\S)/g) ?? []).length > 0;

const quoteFields = {
  noteId: note.id,
  text: note.text,
  title: book.title,
  attribution: note.attribution,
  chapter: note.chapter,
  page: note.page,
};

/** A left join leaves every column empty once the Quote is gone. */
type QuoteRow = Record<keyof typeof quoteFields, string | null>;
const asQuote = (row: QuoteRow | null): PromptQuote | null =>
  row?.noteId
    ? {
        noteId: row.noteId,
        text: row.text!,
        source: [row.title ?? row.attribution, describePlace(row.chapter!, row.page!)]
          .filter(Boolean)
          .join(", "),
      }
    : null;

const present = (prompt: CatalogPrompt, books: PromptBook[], quote: PromptQuote | null): Prompt => ({
  key: prompt.key,
  text: prompt.text,
  form: FORMS[prompt.form],
  invented: prompt.invented ?? false,
  books,
  quote,
});

/** A different starting order for each library, the same every time. */
const shuffled = (ownerId: string, key: string) =>
  createHash("sha256").update(`${ownerId}:${key}`).digest("hex");

/**
 * Choose the next prompt. New ones come first, and among those the kind of thinking asked for least recently. Only the
 * selection is read, and a prompt that needs something the selection lacks is left out.
 */
export async function offerPrompt(
  app: App,
  { selection, again }: z.output<typeof offerInput>,
): Promise<Offer> {
  return app.write((tx) => {
    const chosen = inSelection(app, selection);
    const books = tx
      .select(listed)
      .from(book)
      .where(chosen)
      .orderBy(desc(readOn), asc(book.title), asc(book.id))
      .limit(MAX_BOOKS)
      .all();
    const count = (table: typeof book | typeof note, where: ReturnType<typeof and>) =>
      table === book
        ? tx
            .select({ total: sql<number>`count(*)` })
            .from(book)
            .where(where)
            .get()!.total
        : tx
            .select({ total: sql<number>`count(*)` })
            .from(note)
            .leftJoin(book, eq(book.id, note.bookId))
            .where(where)
            .get()!.total;
    const quoteFilter = quotesOf(app, selection);
    const summary = {
      books: count(book, chosen),
      undated: selection.period
        ? count(
            book,
            and(
              eq(book.ownerId, app.ownerId),
              isNull(book.hiddenAt),
              ne(book.status, "unread"),
              isNull(readOn),
            ),
          )
        : 0,
      quotes: count(note, quoteFilter),
    };
    // A few Quotes are enough to choose from, however large the library is.
    const quotes = summary.quotes
      ? tx
          .select(quoteFields)
          .from(note)
          .leftJoin(book, eq(book.id, note.bookId))
          .where(quoteFilter)
          .orderBy(sql`random()`)
          .limit(12)
          .all()
      : [];
    const long = quotes.find(({ text }) => hasSentences(text));
    const has: Record<Needs, boolean> = {
      nothing: true,
      book: books.length > 0,
      books: books.length > 1,
      quote: quotes.length > 0,
      sentences: long !== undefined,
    };
    const states = new Map(
      tx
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
          (RECENT - age) *
            ((earlier.move === prompt.move ? 4 : 0) + (earlier.needs === prompt.needs ? 1 : 0)) +
          (age === 0 && earlier.form === prompt.form ? 1 : 0),
        0,
      );
    // Choosing again starts with the prompts seen longest ago.
    const pool = unseen.length
      ? unseen
      : again
        ? suitable
            .sort((one, two) => states.get(one.key)!.turn - states.get(two.key)!.turn)
            .slice(0, Math.max(1, Math.ceil(suitable.length / 2)))
        : [];
    const [next] = pool
      .map((prompt) => ({ prompt, close: closeness(prompt), order: shuffled(app.ownerId, prompt.key) }))
      .sort((one, two) => one.close - two.close || (one.order < two.order ? -1 : 1));
    if (!next) return { prompt: null, canRepeat: suitable.length > 0, ...summary };
    const { prompt } = next;
    const turn = Math.max(0, ...[...states.values()].map((state) => state.turn)) + 1;
    tx.insert(promptState)
      .values({ ownerId: app.ownerId, promptKey: prompt.key, turn, dismissed: false })
      .onConflictDoUpdate({ target: [promptState.ownerId, promptState.promptKey], set: { turn } })
      .run();
    const quote = prompt.needs === "quote" ? quotes[0] : prompt.needs === "sentences" ? long : undefined;
    return { prompt: present(prompt, books, asQuote(quote ?? null)), canRepeat: true, ...summary };
  });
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

export async function savePrompt(app: App, input: z.output<typeof saveInput>) {
  const prompt = known(input.key);
  return app.write((tx) => {
    const books = input.books.length
      ? tx
          .select({ id: book.id })
          .from(book)
          .where(and(eq(book.ownerId, app.ownerId), inArray(book.id, input.books)))
          .all()
      : [];
    if (books.length !== new Set(input.books).size) throw notFound("book");
    const quote = usableQuote(app, tx, input.noteId);
    if (input.noteId && !quote) throw new AppError("quote_gone", 409, "That Quote is in Trash or deleted.");
    const id = randomUUID();
    tx.insert(savedPrompt)
      .values({
        id,
        ownerId: app.ownerId,
        promptKey: prompt.key,
        text: prompt.text,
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
    .leftJoin(note, and(eq(note.id, savedPrompt.noteId), isNull(note.trashedAt)))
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
        invented: prompt?.invented ?? false,
        books: books
          .filter((item) => item.promptId === id)
          .map(({ id: bookId, title, author }) => ({ id: bookId, title, author })),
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
export function linkPrompt(app: App, tx: Db, essayId: string, input: z.output<typeof promptRef>) {
  const prompt = known(input.key);
  tx.insert(essayPrompt)
    .values({
      essayId,
      promptKey: prompt.key,
      text: prompt.text,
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
