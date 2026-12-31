import "server-only";
import { randomUUID } from "node:crypto";
import { and, count, eq, inArray, isNotNull, isNull, notExists, or } from "drizzle-orm";
import type { z } from "zod";
import { consentOf, withModel } from "@/features/answers/server/ask";
import { readAnswers } from "@/features/answers/server/settings";
import { insertBook } from "@/features/library/server/books";
import { cleanAddress } from "@/features/library/shared/address";
import { editionInput, MAX_TAG } from "@/features/library/shared/library";
import { checkFacts, formOf, hasPage, readFacts, writeFacts } from "@/features/library/shared/media";
import { insertNote } from "@/features/notes/server/notes";
import { NOTHING, tallyOf } from "@/features/worlds/server/earning";
import type { Earned } from "@/features/worlds/shared/planets";
import { noteInput } from "@/features/notes/shared/notes";
import { lookUp } from "@/features/words/server/thesaurus";
import {
  book,
  connection,
  essayCitation,
  essayNote,
  essayPrompt,
  highlight,
  importSource,
  note,
  reflection,
  reflectionEvidence,
  savedPrompt,
  tag,
} from "@/server/db/schema";
import { checked } from "@/server/db/query";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import {
  type addInput,
  type ImportNote,
  type ImportRules,
  type ImportWork,
  isComing,
  MOST_NOTES,
  type Proposal,
  savedText,
  type sortInput,
  type undoInput,
} from "../shared/import";
import { type Dated, datedIn, latestDay, withoutDated } from "../shared/dated";
import { isCopied, linkIn, PARTED } from "../shared/marks";
import { sortPlainly } from "../shared/plain";
import { CHECKS, type Habits, questionsFor, withContext, withHabits } from "../shared/questions";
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
export type Book = Pick<typeof book.$inferSelect, "id" | "title" | "author" | "medium" | "hiddenAt"> & {
  /** The kind of a talk. */
  form?: string | null;
};

export const booksOf = (app: App, db: Pick<App["db"], "select"> = app.db): Book[] =>
  db
    .select({
      id: book.id,
      title: book.title,
      author: book.author,
      medium: book.medium,
      hiddenAt: book.hiddenAt,
      facts: book.facts,
    })
    .from(book)
    .where(eq(book.ownerId, app.ownerId))
    .all()
    .map(({ facts, ...one }) => {
      const form = formOf(one.medium, one.medium === "talk" ? readFacts(one.medium, facts) : {});
      return form ? { ...one, form } : one;
    });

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
  { text, isPlain, bookId }: Omit<z.output<typeof sortInput>, "id">,
  request: Pick<Request, "signal">,
): Promise<Proposal> {
  const lines = text.split(/\r\n?|\n/);
  const { provider, sorting } = readAnswers(app);
  const books = booksOf(app);
  const chosen = bookId === null ? null : books.find(({ id }) => id === bookId);
  if (chosen === undefined) {
    throw new AppError(
      "not_found",
      404,
      "The book or other work you chose isn’t in your library anymore. Choose another.",
    );
  }
  const dated = datedIn(lines, latestDay(app.timestamp()));
  /** Numbered thoughts are read by the app itself, so a model gets only what is left. */
  const rest = withoutDated(lines, dated);
  const show = (reply: Sorting, by: string) =>
    present(app, { lines, reply, dated, rules: sorting, books, chosen, by });
  if (isPlain || provider === "off" || !rest.some((line) => /[\p{L}\p{N}]/u.test(line))) {
    return show(sortPlainly(rest, { rules: sorting, isNamed: chosen !== null }), "");
  }
  if (provider === "ollama" && text.length > MOST_FOR_OLLAMA) {
    throw new AppError(
      "sort_too_long",
      413,
      `AI on this computer can read up to ${MOST_FOR_OLLAMA.toLocaleString("en")} letters at once. Paste your notes in smaller parts.`,
    );
  }
  const rules = sortRules.strip().parse(sorting);
  const known = knownFor(app, books, rest.join("\n"));
  const sorted = await withModel(
    app,
    consentOf(app),
    { purpose: "sort_notes", hits: [], lane: "sorting" },
    request,
    (ask) => sortWith(ask, { known, rules, lines: rest }),
    () => new AppError("sort_unusable", 502, "AI couldn’t sort these notes."),
  );
  return show(sorted.sorting, sorted.by);
}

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

const tooMany = (notes: number) =>
  new AppError(
    "sort_too_many",
    413,
    `That’s ${notes.toLocaleString("en")} notes, and you can sort up to ${MOST_NOTES.toLocaleString("en")} at once. Paste them in smaller parts.`,
  );

/** The names of a book as they are compared. A paste can name many works, and each is looked up among all of these. */
const plainNames = new WeakMap<Book, { title: string; author: string }>();
function namesOf(one: Book) {
  const names = plainNames.get(one) ?? { title: plain(one.title), author: plain(one.author) };
  plainNames.set(one, names);
  return names;
}

interface Presented {
  lines: string[];
  reply: Sorting;
  /** Numbered thoughts that the reply knows nothing about. */
  dated: Dated[];
  rules: ImportRules;
  books: Book[];
  /** The work that the reader chose for all of them. */
  chosen?: Book | null;
  by: string;
  origin?: Origin | null;
  saved?: Set<string>;
  /** What the reader answered for an earlier source of the same import. */
  habits?: Habits;
}

/** Look up at most this many parted words for one paste. */
const MOST_LOOKED_UP = 300;
/** Put words together that a line or a scan parted, such as "litera-ture". Both have to be in the dictionary that way only. */
function mendWords() {
  let left = MOST_LOOKED_UP;
  const isWord = (word: string) => {
    if (left-- <= 0) return false;
    try {
      return lookUp(word).word !== null;
    } catch {
      return false;
    }
  };
  return (text: string) =>
    text.replace(PARTED, (all, start: string, end: string) =>
      isWord(start + end) && !(isWord(start) && isWord(end)) ? start + end : all,
    );
}

/** Turn what was sorted into what the reader reviews. Every line that says something is on the page. */
export function present(
  app: App,
  {
    lines,
    reply: sorted,
    dated,
    rules,
    books,
    chosen = null,
    by,
    origin = null,
    saved = savedTexts(app),
    habits = {},
  }: Presented,
): Proposal {
  const thoughts = new Map(dated.map((one) => [one.start, one]));
  const reply: Sorting = {
    ...sorted,
    notes: [
      ...sorted.notes,
      ...dated.map(({ start, end }) => ({
        ...{ kind: "thought" as const, start, end, work: null, under: null, speaker: null },
        ...{ chapters: [], headingTags: [], topics: [], comment: [], flags: [] },
      })),
    ].sort((one, other) => one.start - other.start),
  };
  if (reply.notes.length > MOST_NOTES) throw tooMany(reply.notes.length);
  // A credit below each of two Quotes names the same work twice.
  const works: ImportWork[] = chosen ? [inLibrary(chosen, chosen)] : origin ? [origin.work] : [];
  /** What the notes call the chosen work, when that is not its title in the library. */
  let called: Omit<ImportWork, "book"> | null = null;
  const isOnly =
    chosen !== null &&
    new Set(reply.works.map(({ title }) => plain(title.text))).size === 1 &&
    reply.works.some(({ author }) => author && isSameAuthor(chosen.author, author.text));
  const places = new Map<number, number>();
  /** Links that a work has by now. */
  const links = new Set<string>();
  const mend = mendWords();
  const keyOf = ({ book: known, medium, title, author }: ImportWork) =>
    known ? known.id : JSON.stringify([medium, plain(title), plain(author)]);
  const keys = new Map(works.map((work, index) => [keyOf(work), index]));
  for (const { title, author, medium } of reply.works) {
    const link = medium === "article" ? linkIn(lines.slice(title.line - 1, title.line + 1).join("\n")) : null;
    const found = {
      ...{ title: title.text, author: author?.text ?? "", medium },
      ...(link && { url: cleanAddress(link) }),
    };
    const work = matched(books, found);
    if (link && work.url && !chosen) links.add(link);
    if (chosen && isChosen(chosen, called, { ...work, ...found }, isOnly)) {
      // The page shows what the notes call it, so a wrong choice is easy to see.
      if (plain(found.title) !== plain(chosen.title) && found.title.length > (called?.title.length ?? 0)) {
        called = found;
      }
      works[0] = inLibrary(called ?? found, chosen);
      places.set(title.line, 0);
      continue;
    }
    const key = keyOf(work);
    const known = keys.get(key) ?? works.push(work) - 1;
    keys.set(key, known);
    places.set(title.line, known);
  }
  const blank: Omit<ImportNote, "id" | "text"> = {
    kind: "thought",
    repaired: null,
    isRepaired: false,
    comment: "",
    speaker: "",
    // A model leaves out what is clear. Without one, a Note above every title or with no credit is from no work.
    work: works.length && (chosen || origin || by) ? 0 : null,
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
    // A Quote has a place for context. A Thought begins with it.
    const context =
      rules.lowerHeading === "context"
        ? reply.notes[index]!.headingTags.map((line) => headingWords(lines[line - 1]!)).join(", ")
        : "";
    const chapter = [
      origin?.episode,
      one.chapter,
      one.chapter && place.chapter ? `chapter ${place.chapter}` : place.chapter,
      one.kind === "thought" && context,
    ]
      .filter(Boolean)
      .join(", ");
    // What is too long for its own field goes into the comment as well.
    const long = [chapter, one.speaker].filter((words) => words.length > MOST_SHORT);
    const said = [...long, one.kind === "quote" && context && `Context: ${context}`, one.comment]
      .filter(Boolean)
      .join("\n");
    const comment = one.under ? withContext(said, one.under.text) : said;
    // A word that is missing could turn a Quote around, so the reader is told what it was.
    const missing = reply.leftOut.flatMap((gone) =>
      lines
        .slice(Math.max(gone.start, start) - 1, Math.max(0, Math.min(gone.end, end)))
        .filter((line) => line.trim())
        .map((line) => `“${line.trim().replace(/^> ?/, "").slice(0, MOST_SHORT)}”`),
    );
    let isFirst = true;
    const thought = thoughts.get(start);
    parts.forEach((text, part) => {
      if (!text.trim() && isDivided) return;
      const mended =
        rules.repairs && !thought && repaired[part] === text ? mend(text) : (repaired[part] ?? text);
      const isParted = mended !== text && (repaired[part] ?? text) === text;
      const checks = one.flags
        .filter((flag) => flag !== "several_paragraphs" || !isDivided)
        .flatMap((flag) => CHECKS[flag] ?? []);
      if ([...unsure].some((line) => line >= start && line <= end))
        checks.push("One of these fixes is a guess.");
      if (isParted) checks.push(CHECKS.parted!);
      const isFromBible = !thought && isCopied(text);
      if (isFromBible) checks.push(CHECKS.copied!);
      if (missing.length) checks.push(`Missing from the middle: ${missing.join(", ")}.`);
      const note: ImportNote = {
        ...blank,
        id: randomUUID(),
        kind: one.kind,
        text,
        repaired: mended === text ? null : mended,
        comment: isFirst ? comment : "",
        speaker: (thought ? "" : one.speaker || origin?.speaker || "").slice(0, MOST_SHORT),
        work: thought ? null : (places.get(work ?? 0) ?? blank.work),
        chapter: chapter.slice(0, MOST_SHORT),
        page: place.page,
        tags: (context ? [] : one.tags).map((name) => name.slice(0, MAX_TAG)).filter(Boolean),
        suggested: one.topics,
        checks,
        line: start,
        flags: [
          ...one.flags,
          ...(isParted ? (["parted"] as const) : []),
          ...(isFromBible ? (["copied"] as const) : []),
          // The heading itself, and not what stands before or after it in the same field.
          ...(chapter && chapter === one.chapter && reply.notes[index]!.chapters.length === 1
            ? (["heading"] as const)
            : []),
        ],
        ...(one.under && { under: one.under }),
        ...(thought?.day && { written: thought.day }),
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
    // A link that only says where the article is stands beside its title.
    if (role === "ignored" && !links.has(lines[line - 1]!.trim()))
      leaveOut(line, headingWords(lines[line - 1]!), "heading");
  }
  if (notes.length > MOST_NOTES) throw tooMany(notes.length);
  const proposal: Proposal = withHabits(
    {
      works,
      // Sorting is stable, so the parts of one Quote stay in order.
      notes: notes.sort((one, other) => one.line - other.line).map(({ note: one }) => one),
      by,
    },
    habits,
  );
  const questions = questionsFor(proposal, habits);
  return questions.length ? { ...proposal, asked: { questions, at: 0 } } : proposal;
}

/** Find the work in the library. A missing author fits any, and a missing medium was only guessed. */
export function matched(books: Book[], work: Omit<ImportWork, "book">): ImportWork {
  const [title, author] = [plain(work.title), plain(work.author)];
  const same = books.filter(
    (one) =>
      namesOf(one).title === title &&
      (one.medium === work.medium || (author !== "" && namesOf(one).author === author)) &&
      (!author || !one.author || namesOf(one).author === author),
  );
  const book = [...same].sort(
    (one, other) =>
      Number(one.hiddenAt !== null) - Number(other.hiddenAt !== null) ||
      Number(other.medium === work.medium) - Number(one.medium === work.medium),
  )[0];
  return book ? inLibrary(work, book) : { ...work, book: null };
}

/** Exactly the same work. The reader does not see this choice, so nothing is guessed. */
const sameWork = (books: Book[], work: Omit<ImportWork, "book">): string | null =>
  books.find(
    (one) =>
      one.medium === work.medium &&
      namesOf(one).title === plain(work.title) &&
      namesOf(one).author === plain(work.author),
  )?.id ?? null;

const inLibrary = (
  { title, author, medium }: Omit<ImportWork, "book">,
  { id, ...book }: Book,
): ImportWork => ({
  title,
  author,
  medium,
  book: {
    id,
    title: book.title,
    author: book.author,
    medium: book.medium,
    ...(book.form && { form: book.form }),
  },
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

const MOST_TITLE = 80;
/** What the list calls a review: the work it is from, or else how it begins. */
export function titleOf(proposal: Proposal, text: string): string {
  const first = proposal.notes.find(isComing);
  const work = first && first.work !== null ? proposal.works[first.work] : undefined;
  const words = (work?.book ?? work)?.title ?? first?.text ?? text;
  const line = words.trim().split("\n")[0]!.trim();
  return line.length > MOST_TITLE ? `${line.slice(0, MOST_TITLE - 1).trimEnd()}…` : line;
}

/** Which of these Notes the reader has already, also in Trash. */
export const knownNotes = (app: App, db: Pick<App["db"], "select">, ids: string[]): Set<string> =>
  new Set(
    db
      .select({ id: note.id })
      .from(note)
      .where(and(checked(note.ownerId, app.ownerId), inArray(note.id, ids)))
      .all()
      .map(({ id }) => id),
  );

/**
 * Add the Notes the reader approved, and the works they need, all at once or not at all. The saved review they are from
 * keeps the others, unless it is over.
 */
export async function addNotes(
  app: App,
  { works, notes, sourceId, editor, isLast }: z.output<typeof addInput>,
): Promise<{ added: number; earned: Earned }> {
  if (notes.some(({ work }) => work !== null && work >= works.length)) {
    throw new AppError("invalid_input", 400, "One of these sources is missing. Choose it again.");
  }
  const latest = latestDay(app.timestamp());
  // One import brings a few planets and one plant for each work, however many requests it takes.
  const importId = sourceId ?? randomUUID();
  const { added, earned } = await app.write((tx) => {
    let total = 0;
    const tally = tallyOf();
    // Another review can have added the same work since this one was opened.
    const books = works.some(({ bookId }) => bookId === null) ? booksOf(app, tx) : [];
    const ids = works.map((work) => work.bookId ?? sameWork(books, work));
    const known = knownNotes(
      app,
      tx,
      notes.map(({ id }) => id),
    );
    const isReview =
      sourceId === null
        ? undefined
        : and(eq(importSource.id, sourceId), eq(importSource.ownerId, app.ownerId));
    const found = isReview && tx.select().from(importSource).where(isReview).get();
    const review = found?.state === "sorted" ? found : undefined;
    const isBehind = review !== undefined && editor !== null && review.editor !== editor;
    if (isReview && notes.some(({ id }) => !known.has(id))) {
      if (!review) {
        throw new AppError(
          "import_gone",
          409,
          "You added or removed these notes in another tab. Reload the page to see what’s left.",
        );
      }
      if (isBehind) throw reviewMoved();
    }
    for (const one of notes) {
      const { id, kind, text, comment, speaker, work, chapter, page, tags, written } = one;
      // A repeated request adds nothing, and so no work either.
      if (known.has(id)) continue;
      if (work !== null) {
        const { title, author, medium, kind, status, url } = works[work]!;
        const facts = kind && writeFacts(checkFacts(medium, { kind }) ?? {});
        const values = {
          title,
          author,
          medium,
          status,
          ...(facts && { facts }),
          ...(hasPage(medium) && url && { url: cleanAddress(url) }),
        };
        // The reader may have given two of them the same name.
        ids[work] ??= sameWork(books, works[work]!);
        if (!ids[work]) {
          const made = insertBook(app, tx, values, editionInput.parse({}), importId);
          ids[work] = made.bookId;
          tally.work(made.counted.planetId);
          books.push({ id: ids[work], title, author, medium, hiddenAt: null });
        }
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
      const made = insertNote(
        app,
        tx,
        { ...input, id },
        written && written <= latest ? written : null,
        importId,
      );
      if (!made) continue;
      total++;
      tally.note(made.fed);
    }
    // Only what is still to be reviewed holds the pasted words.
    if (review && !isBehind) {
      if (!isLast) {
        const sent = new Set(notes.map(({ id }) => id));
        const proposal = JSON.parse(review.proposal!) as Proposal;
        const left = proposal.notes.filter(({ id }) => !sent.has(id));
        tx.update(importSource)
          .set({
            proposal: JSON.stringify({ ...proposal, notes: left }),
            notes: left.filter(isComing).length,
            added: review.added + total,
            // The list may have named it after a Note that has left.
            ...(review.isAlone && { title: titleOf({ ...proposal, notes: left }, "") }),
            // Nobody can go back to the text now, and it holds the words of the added Notes.
            text: "",
          })
          .where(isReview)
          .run();
      } else if (review.isAlone) tx.delete(importSource).where(isReview).run();
      else
        tx.update(importSource)
          .set({ state: "added", notes: review.added + notes.length, text: "", proposal: null })
          .where(isReview)
          .run();
    }
    app.audit(tx, "note_import.add", null, `Notes ${total}`);
    return { added: total, earned: total ? tally.sum(app, tx) : NOTHING };
  });
  if (sourceId !== null) app.library.forget();
  return { added, earned };
}

/** Two tabs would take back each other's changes, so the one that opened a review last has it. */
export const reviewMoved = () =>
  new AppError(
    "review_moved",
    409,
    "This review is open in another tab, so your changes here weren’t saved. Close the other tab, then open the review again.",
  );

/** Move Notes that were just added to Trash. One that was changed, highlighted, linked or used in writing since stays. */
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
            tx.select({ one: reflection.id }).from(reflection).where(eq(reflection.noteId, note.id)),
            tx
              .select({ one: reflectionEvidence.id })
              .from(reflectionEvidence)
              .where(eq(reflectionEvidence.noteId, note.id)),
            tx.select({ one: savedPrompt.id }).from(savedPrompt).where(eq(savedPrompt.noteId, note.id)),
          ].map((use) => notExists(use)),
        ),
      )
      .run();
    app.audit(tx, "note_import.undo", null, `Notes ${changes}`);
    // Counts those that went before as well, because the answer to an earlier try can be lost.
    return tx
      .select({ total: count() })
      .from(note)
      .where(and(eq(note.ownerId, app.ownerId), inArray(note.id, ids), isNotNull(note.trashedAt)))
      .get()!.total;
  });
  return { moved };
}
