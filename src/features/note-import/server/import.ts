import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, ne, notExists, or } from "drizzle-orm";
import type { z } from "zod";
import { consentOf, withModel } from "@/features/answers/server/ask";
import { readAnswers } from "@/features/answers/server/settings";
import { insertBook } from "@/features/library/server/books";
import { editionInput, MAX_TAG } from "@/features/library/shared/library";
import { checkFacts, writeFacts } from "@/features/library/shared/media";
import { insertNote } from "@/features/notes/server/notes";
import { noteInput } from "@/features/notes/shared/notes";
import {
  book,
  connection,
  essayCitation,
  essayNote,
  essayPrompt,
  highlight,
  importSource,
  note,
  tag,
} from "@/server/db/schema";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import {
  type addInput,
  type ImportNote,
  type ImportRules,
  type ImportWork,
  MOST_NOTES,
  type Proposal,
  savedText,
  type sortInput,
  type undoInput,
} from "../shared/import";
import { sortPlainly } from "../shared/plain";
import { headingWords, isDivider, makeNotes, sortRules, type Sorting } from "../shared/sorting";
import { sortWith } from "./sort";

/** A model on this computer reads far less at once than a hosted one. */
export const MOST_FOR_OLLAMA = 10_000;
/** Enough of the library to name things the same way again. */
const MOST_KNOWN = { works: 20, tags: 200 };

/** Accents on Latin letters do not count. In other scripts such marks make another word. */
const fold = (words: string) =>
  words
    .normalize("NFKD")
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .normalize("NFKC")
    .toLowerCase();
const plain = (words: string) => fold(words).replace(/\s+/g, " ").trim();
/** Only words, with a space around each, so that a short title is not found inside a longer word. */
export const wordsOf = (words: string) =>
  ` ${
    fold(words)
      .match(/[\p{L}\p{N}\p{M}]+/gu)
      ?.join(" ") ?? ""
  } `;
export type Book = Pick<typeof book.$inferSelect, "id" | "title" | "author" | "medium" | "hiddenAt">;

export const booksOf = (app: App): Book[] =>
  app.db
    .select({
      id: book.id,
      title: book.title,
      author: book.author,
      medium: book.medium,
      hiddenAt: book.hiddenAt,
    })
    .from(book)
    .where(eq(book.ownerId, app.ownerId))
    .all();

/** What the library already calls things that the text names. Tags suggested earlier in this import come first. */
export function knownFor(app: App, books: Book[], text: string, before: string[] = []) {
  const pasted = wordsOf(text);
  const tags = app.db
    .select({ name: tag.name })
    .from(tag)
    .where(eq(tag.ownerId, app.ownerId))
    .limit(MOST_KNOWN.tags)
    .all()
    .map(({ name }) => name);
  return {
    works: books
      .filter(({ title, hiddenAt }) => !hiddenAt && wordsOf(title).trim() && pasted.includes(wordsOf(title)))
      .sort((one, other) => other.title.length - one.title.length)
      .slice(0, MOST_KNOWN.works)
      .map(({ title, author, medium }) => ({ title, author, medium })),
    tags: [...new Set([...before.slice(0, MOST_KNOWN.tags / 2), ...tags])].slice(0, MOST_KNOWN.tags),
  };
}

/** Send the text to whoever the reader chose. Without a model, split it by empty lines. */
export async function propose(
  app: App,
  { text, isPlain, bookId }: z.output<typeof sortInput>,
  request: Request,
): Promise<Proposal> {
  const lines = text.split(/\r\n?|\n/);
  const { provider, sorting } = readAnswers(app);
  const books = booksOf(app);
  const chosen = bookId === null ? null : books.find(({ id }) => id === bookId);
  if (chosen === undefined) {
    throw new AppError("not_found", 404, "The work you chose is no longer in your library. Choose another.");
  }
  if (isPlain || provider === "off") {
    return present(app, lines, sortPlainly(lines, sorting), sorting, books, chosen, "");
  }
  if (provider === "ollama" && text.length > MOST_FOR_OLLAMA) {
    throw new AppError(
      "sort_too_long",
      413,
      `A model on this computer reads up to ${MOST_FOR_OLLAMA.toLocaleString("en")} letters at once. Paste your notes in parts.`,
    );
  }
  const rules = sortRules.strip().parse(sorting);
  const known = knownFor(app, books, text);
  const sorted = await withModel(
    app,
    consentOf(app),
    { purpose: "sort_notes", hits: [] },
    request,
    (ask) => sortWith(ask, { known, rules, lines }),
    () => new AppError("sort_unusable", 502, "The model did not sort these notes in a usable way."),
  );
  return present(app, lines, sorted.sorting, sorting, books, chosen, sorted.by);
}

const CHECKS = {
  cut_off: "It may start or end in the middle of a sentence.",
  check_speaker: "Check who said this.",
  check_kind: "Check whether this is a Quote or your own thought.",
  several_paragraphs: "It has several paragraphs. You can divide it.",
};

const MOST_SHORT = 200;
/** A line with a name can also say where the words stand, such as "The Quiet Harbor, p. 42". */
function placeIn(line: string, names: (string | undefined)[]) {
  // A number in the title is part of the title.
  const rest = names.reduce<string>((words, name) => (name ? words.replaceAll(name, " ") : words), line);
  const all = (numbers: RegExp) => [...rest.matchAll(numbers)].map((found) => found[1]).join(", ");
  return {
    page: all(/\b(?:pp?|page)\b\.? ?(\d+(?: ?[-–] ?\d+)?)/gi),
    chapter: all(/\bchapter\b\.? ?(\d+(?: ?[-–] ?\d+)?)/gi),
  };
}

/** What all of these notes are from, when the reader named it in a list of sources. */
export interface Origin {
  work: ImportWork;
  episode: string;
  /** Who speaks in it, when that is not the author of the work. */
  speaker: string;
}

/** The words of every Note in the library, to tell which ones came in before. */
export const savedTexts = (app: App) =>
  new Set(
    app.db
      .select({ text: note.text })
      .from(note)
      .where(and(eq(note.ownerId, app.ownerId), isNull(note.trashedAt)))
      .all()
      .map(({ text }) => plain(text)),
  );

/** Whether a Note is in the library already, as a Quote or a Thought and with or without its repairs. */
export const isSaved = (saved: Set<string>, note: ImportNote) =>
  [note.text, note.repaired ?? note.text].some((words) =>
    (["quote", "thought"] as const).some((kind) => saved.has(plain(savedText({ ...note, kind }, words)))),
  );

/** Turn what was sorted into what the reader reviews. Every line that says something is on the page. */
export function present(
  app: App,
  lines: string[],
  reply: Sorting,
  rules: ImportRules,
  books: Book[],
  chosen: Book | null,
  by: string,
  origin: Origin | null = null,
  saved = savedTexts(app),
): Proposal {
  // A credit below each of two Quotes names the same work twice.
  const works: ImportWork[] = chosen ? [inLibrary(chosen, chosen)] : origin ? [origin.work] : [];
  /** What the notes call the chosen work, when that is not its title in the library. */
  let called: Omit<ImportWork, "book"> | null = null;
  const isOnly =
    chosen !== null &&
    new Set(reply.works.map(({ title }) => plain(title.text))).size === 1 &&
    reply.works.some(({ author }) => author && isSameAuthor(chosen.author, author.text));
  const places = new Map<number, number>();
  for (const { title, author, medium } of reply.works) {
    const found = { title: title.text, author: author?.text ?? "", medium };
    const work = matched(books, found);
    if (chosen && isChosen(chosen, called, { ...work, ...found }, isOnly)) {
      // The page shows what the notes call it, so a wrong choice is easy to see.
      if (plain(found.title) !== plain(chosen.title) && found.title.length > (called?.title.length ?? 0)) {
        called = found;
      }
      works[0] = inLibrary(called ?? found, chosen);
      places.set(title.line, 0);
      continue;
    }
    const known = works.findIndex((one) =>
      work.book
        ? one.book?.id === work.book.id
        : !one.book &&
          one.medium === medium &&
          plain(one.title) === plain(work.title) &&
          plain(one.author) === plain(work.author),
    );
    places.set(title.line, known < 0 ? works.push(work) - 1 : known);
  }
  const blank: Omit<ImportNote, "id" | "text"> = {
    kind: "thought",
    repaired: null,
    isRepaired: false,
    comment: "",
    speaker: "",
    work: works.length ? 0 : null,
    chapter: "",
    page: "",
    tags: [],
    suggested: [],
    checks: [],
    out: "",
  };
  const unsure = new Set(reply.repairs.filter(({ sure }) => !sure).map(({ line }) => line));
  const notes: { line: number; note: ImportNote }[] = [];
  const made = makeNotes(lines, reply);
  for (const [index, one] of made.entries()) {
    const isDivided = rules.longQuotes === "paragraphs" && one.kind === "quote";
    const parts = isDivided ? one.text.split("\n") : [one.text];
    const repaired = isDivided ? one.repaired.split("\n") : [one.repaired];
    const [start, end] = one.lines;
    const { work, speaker } = reply.notes[index]!;
    const source = reply.works.find(({ title }) => title.line === work);
    const named = new Set([work, source?.author?.line, speaker?.line].filter((line) => line != null));
    const place = placeIn([...named].map((line) => lines[line - 1]!).join(" "), [
      source?.title.text,
      source?.author?.text,
      speaker?.text,
    ]);
    const chapter = [
      origin?.episode,
      one.chapter,
      one.chapter && place.chapter ? `chapter ${place.chapter}` : place.chapter,
    ]
      .filter(Boolean)
      .join(", ");
    // What is too long for its own field goes into the comment as well.
    const long = [chapter, one.speaker].filter((words) => words.length > MOST_SHORT);
    const comment = [...long, one.comment].filter(Boolean).join("\n");
    // A word that is missing could turn a Quote around, so the reader is told what it was.
    const missing = reply.leftOut.flatMap((gone) =>
      lines
        .slice(Math.max(gone.start, start) - 1, Math.max(0, Math.min(gone.end, end)))
        .filter((line) => line.trim())
        .map((line) => `“${line.trim().replace(/^> ?/, "").slice(0, MOST_SHORT)}”`),
    );
    let isFirst = true;
    parts.forEach((text, part) => {
      if (!text.trim() && isDivided) return;
      const mended = repaired[part] ?? text;
      const checks = one.flags
        .filter((flag) => flag !== "several_paragraphs" || !isDivided)
        .map((flag) => CHECKS[flag]);
      if ([...unsure].some((line) => line >= start && line <= end))
        checks.push("One of the repairs is a guess.");
      if (missing.length) checks.push(`Left out of the middle: ${missing.join(", ")}.`);
      const note: ImportNote = {
        ...blank,
        id: randomUUID(),
        kind: one.kind,
        text,
        repaired: mended === text ? null : mended,
        comment: isFirst ? comment : "",
        speaker: (one.speaker || origin?.speaker || "").slice(0, MOST_SHORT),
        work: places.get(work ?? 0) ?? blank.work,
        chapter: chapter.slice(0, MOST_SHORT),
        page: place.page,
        tags: one.tags.map((name) => name.slice(0, MAX_TAG)).filter(Boolean),
        suggested: one.topics,
        checks,
      };
      const out = isSaved(saved, note) ? "saved" : chosen && isNameOf(chosen, text) ? "named" : "";
      notes.push({ line: start, note: { ...note, out } });
      isFirst = false;
    });
  }
  const leaveOut = (line: number, text: string, out: ImportNote["out"]) =>
    notes.push({ line, note: { ...blank, id: randomUUID(), text, out } });
  for (const { start, end, reason } of reply.leftOut) {
    for (let line = start; line <= end; line++) {
      const text = lines[line - 1]!.trim();
      if (reason !== "divider" && text && !isDivider(text)) leaveOut(line, text, reason);
    }
  }
  for (const { line, role } of reply.headings) {
    if (role === "ignored") leaveOut(line, headingWords(lines[line - 1]!), "heading");
  }
  if (notes.length > MOST_NOTES) {
    throw new AppError(
      "sort_too_many",
      413,
      `This makes ${notes.length.toLocaleString("en")} Notes. Paste a part with up to ${MOST_NOTES.toLocaleString("en")}.`,
    );
  }
  return {
    works,
    // Sorting is stable, so the parts of one Quote stay in order.
    notes: notes.sort((one, other) => one.line - other.line).map(({ note: one }) => one),
    by,
  };
}

/** Find the work in the library. A missing author fits any, and a missing medium was only guessed. */
export function matched(books: Book[], work: Omit<ImportWork, "book">): ImportWork {
  const [title, author] = [plain(work.title), plain(work.author)];
  const same = books.filter(
    (one) =>
      plain(one.title) === title &&
      (one.medium === work.medium || (author !== "" && plain(one.author) === author)) &&
      (!author || !one.author || plain(one.author) === author),
  );
  const book = [...same].sort(
    (one, other) =>
      Number(one.hiddenAt !== null) - Number(other.hiddenAt !== null) ||
      Number(other.medium === work.medium) - Number(one.medium === work.medium),
  )[0];
  return book ? inLibrary(work, book) : { ...work, book: null };
}

export const inLibrary = (
  { title, author, medium }: Omit<ImportWork, "book">,
  { id, ...book }: Book,
): ImportWork => ({
  title,
  author,
  medium,
  book: { id, title: book.title, author: book.author, medium: book.medium },
});

/** A title without what follows it, such as ": A Novel". Notes seldom repeat that part. */
const mainTitle = (title: string) => wordsOf(title.normalize("NFKC").split(/\s*[:(]|\s[-–—]\s/)[0] || title);
/** The same title, or one without the part that follows. Two different parts are two works. */
function isSameTitle(one: string, other: string): boolean {
  const [main, words] = [mainTitle(one), wordsOf(one)];
  const [otherMain, otherWords] = [mainTitle(other), wordsOf(other)];
  return words === otherWords || (main === otherMain && (main === words || otherMain === otherWords));
}
/** The same last name, and the same first letter where both have more than that. */
function isSameAuthor(one: string, other: string): boolean {
  const last = (words: string) => words.trim().split(" ").at(-1);
  /** As written, and with "Example, Ada" turned around. */
  const orders = (name: string) => [name, name.replace(/^([^,]+),([^,]+)$/, "$2 $1")].map(wordsOf);
  return orders(one).some((a) =>
    orders(other).some(
      (b) =>
        a.trim() !== "" &&
        b.trim() !== "" &&
        (a.includes(b) || b.includes(a) || (last(a) === last(b) && a[1] === b[1])),
    ),
  );
}

/** Whether the notes name the work that the reader chose. The only work they name, by its author, may have another title. */
function isChosen(
  chosen: Book,
  called: Omit<ImportWork, "book"> | null,
  { title, author, book: known }: ImportWork,
  isOnly: boolean,
): boolean {
  if (chosen.author.trim() && author.trim() && !isSameAuthor(chosen.author, author)) return false;
  const isTitle = plain(title) === plain(chosen.title);
  // The library can hold this very work beside the choice. With one title on both, the author decides.
  const isExact = !author.trim() || plain(author) === plain(chosen.author);
  if (known && known.id !== chosen.id && !(isTitle && (isExact || plain(known.author) !== plain(author)))) {
    return false;
  }
  if (isTitle) return true;
  if (isSameTitle(title, chosen.title)) return !called || isSameTitle(title, called.title);
  return isOnly;
}

/** Whether a Note holds only the title or the author of the work that the reader chose. */
function isNameOf({ title, author }: Book, text: string): boolean {
  const words = wordsOf(text).trim();
  const by = wordsOf(author).trim();
  return [title, mainTitle(title)]
    .map((name) => wordsOf(name).trim())
    .some(
      (name) =>
        name && [name, ...(by ? [by, `by ${by}`, `${name} ${by}`, `${name} by ${by}`] : [])].includes(words),
    );
}

/** Add the Notes the reader approved, and the works they need, all at once or not at all. */
export async function addNotes(
  app: App,
  { works, notes, sourceId }: z.output<typeof addInput>,
): Promise<{ added: number }> {
  if (notes.some(({ work }) => work !== null && work >= works.length)) {
    throw new AppError("invalid_input", 400, "One of these works is missing. Choose it again.");
  }
  const added = await app.write((tx) => {
    let total = 0;
    const ids = works.map(({ bookId }) => bookId);
    const known = new Set(
      tx
        .select({ id: note.id })
        .from(note)
        .where(
          and(
            eq(note.ownerId, app.ownerId),
            inArray(
              note.id,
              notes.map(({ id }) => id),
            ),
          ),
        )
        .all()
        .map(({ id }) => id),
    );
    if (sourceId !== null && notes.some(({ id }) => !known.has(id))) {
      const isOpen = and(
        eq(importSource.id, sourceId),
        eq(importSource.ownerId, app.ownerId),
        ne(importSource.state, "added"),
      );
      if (!tx.select({ id: importSource.id }).from(importSource).where(isOpen).get()) {
        throw new AppError(
          "import_gone",
          409,
          "This source was added or dropped in another tab. Reload the page to see what is left.",
        );
      }
    }
    for (const one of notes) {
      const { id, kind, text, comment, speaker, work, chapter, page, tags } = one;
      // A repeated request adds nothing, and so no work either.
      if (known.has(id)) continue;
      if (work !== null) {
        const { title, author, medium, kind, status } = works[work]!;
        const facts = kind && writeFacts(checkFacts(medium, { kind }) ?? {});
        const values = { title, author, medium, status, ...(facts && { facts }) };
        ids[work] ??= insertBook(app, tx, values, editionInput.parse({}), "import").bookId;
      }
      const bookId = work === null ? null : ids[work]!;
      const isQuote = kind === "quote";
      const input = noteInput.parse({
        kind,
        text: text.trim() && savedText(one, text),
        commentary: isQuote ? comment : "",
        bookId: isQuote ? bookId : null,
        books: !isQuote && bookId ? [bookId] : [],
        chapter: isQuote ? chapter : "",
        page: isQuote ? page : "",
        attribution: isQuote ? speaker : "",
        tags,
      });
      if (insertNote(app, tx, { ...input, id })) total++;
    }
    if (sourceId !== null) {
      // Only what is still to be reviewed holds the pasted words.
      tx.update(importSource)
        .set({ state: "added", notes: notes.length, text: "", proposal: null })
        .where(
          and(
            eq(importSource.id, sourceId),
            eq(importSource.ownerId, app.ownerId),
            ne(importSource.state, "added"),
          ),
        )
        .run();
    }
    app.audit(tx, "note_import.add", null, `Notes ${total}`);
    return total;
  });
  if (sourceId !== null) app.library.forget();
  return { added };
}

/** Move Notes that were just added to Trash. One that was changed, highlighted, linked or used in an essay since stays. */
export async function undoNotes(app: App, { ids }: z.output<typeof undoInput>): Promise<{ moved: number }> {
  const moved = await app.write((tx) => {
    const { changes } = tx
      .update(note)
      .set({ trashedAt: app.timestamp() })
      .where(
        and(
          eq(note.ownerId, app.ownerId),
          inArray(note.id, ids),
          eq(note.revision, 1),
          isNull(note.trashedAt),
          ...[
            tx.select({ one: highlight.id }).from(highlight).where(eq(highlight.noteId, note.id)),
            tx.select({ one: essayNote.noteId }).from(essayNote).where(eq(essayNote.noteId, note.id)),
            tx
              .select({ one: essayCitation.noteId })
              .from(essayCitation)
              .where(eq(essayCitation.noteId, note.id)),
            tx.select({ one: essayPrompt.noteId }).from(essayPrompt).where(eq(essayPrompt.noteId, note.id)),
            tx
              .select({ one: connection.id })
              .from(connection)
              .where(or(eq(connection.noteId, note.id), eq(connection.otherNoteId, note.id))),
          ].map((use) => notExists(use)),
        ),
      )
      .run();
    app.audit(tx, "note_import.undo", null, `Notes ${changes}`);
    return changes;
  });
  return { moved };
}
