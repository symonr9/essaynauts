import "server-only";
import { ownWords } from "@/features/essays/shared/document";
import { displayTitle, typeLabel } from "@/features/essays/shared/essays";
import { asDoc } from "@/features/essays/shared/markdown";
import { type Medium, storedKind, wordsFor } from "@/features/library/shared/media";
import { describePlace, kindLabel, type NoteKind } from "@/features/notes/shared/notes";
import type { App } from "@/server/platform/app";
import { passagesOf } from "../shared/ranking";
import type { Place, RootKind } from "../shared/search";

/** Everything search can find. A highlight is found by itself and opens its Quote. */
export type RecordKind = RootKind | "highlight";
export const RECORD_KINDS: readonly RecordKind[] = ["note", "highlight", "essay", "reflection", "book"];

export interface Passage {
  text: string;
  isThought: boolean;
}

/** One record as it is now, read from the library each time. */
export interface LiveRecord {
  kind: RecordKind;
  id: string;
  root: { kind: RootKind; id: string };
  label: string;
  source: string;
  place: Place;
  /** Something that happened to the reader. It never leaves for a model unless they said it may. */
  isPrivate: boolean;
  books: { id: string; title: string; author: string; part?: string }[];
  /** What a Quote, a highlight or a library entry is from. Others can be about several works. */
  medium?: Medium;
  /** What to call that work, such as "Podcast". */
  form?: string;
  tags: string[];
  passages: Passage[];
  /** The Quote or highlight that the reader's thoughts here are about. */
  quote: string | null;
}

interface Stamp {
  kind: RecordKind;
  id: string;
  stamp: string;
}

const TAGS = (table: string, column: string, id: string) =>
  `coalesce((SELECT group_concat(name, char(31)) FROM (SELECT t.name FROM ${table} j JOIN tag t ON t.id = j.tag_id WHERE j.${column} = ${id} ORDER BY t.name)), '')`;

/** The books behind a record. Their names lead to it, so a renamed or newly linked book counts as a change. */
const BOOKS = (from: string) =>
  `coalesce((SELECT group_concat(s, char(31)) FROM (SELECT DISTINCT b.id || b.revision || '.' || b.updated_at || coalesce(b.hidden_at, '') AS s FROM ${from} ORDER BY s)), '')`;

/**
 * One short value for each record that changes whenever anything searchable about it does. The plus keeps SQLite from
 * finding rows by owner, which would read the whole library again for every page. See `checked` in src/server/db/query.ts.
 */
const STAMPS = [
  `SELECT 'note' AS kind, n.id, n.revision || '|' || n.updated_at || '|' || coalesce(b.revision || '.' || b.updated_at || coalesce(b.hidden_at, ''), '') || '|' || ${TAGS("note_tag", "note_id", "n.id")} || '|' || ${BOOKS("note_book j JOIN book b ON b.id = j.book_id WHERE j.note_id = n.id")} AS stamp
    FROM note n LEFT JOIN book b ON b.id = n.book_id WHERE +n.owner_id = @owner AND n.trashed_at IS NULL
    AND n.id > @after ORDER BY n.id LIMIT @most`,
  `SELECT 'highlight' AS kind, h.id, n.revision || '|' || h.note_revision || '|' || h.start || '|' || h.end || '|' || h.comment || '|' || coalesce(b.revision || '.' || b.updated_at || coalesce(b.hidden_at, ''), '') AS stamp
    FROM highlight h JOIN note n ON n.id = h.note_id LEFT JOIN book b ON b.id = n.book_id
    WHERE +h.owner_id = @owner AND h.unplaced = 0 AND n.trashed_at IS NULL
    AND h.id > @after ORDER BY h.id LIMIT @most`,
  `SELECT 'essay' AS kind, e.id, e.revision || '|' || e.modified_at || '|' || ${TAGS("essay_tag", "essay_id", "e.id")} || '|' || ${BOOKS("book b WHERE b.id IN (SELECT book_id FROM essay_book WHERE essay_id = e.id UNION SELECT book_id FROM essay_citation WHERE essay_id = e.id AND used)")} AS stamp
    FROM essay e WHERE +e.owner_id = @owner AND e.trashed_at IS NULL
    AND e.id > @after ORDER BY e.id LIMIT @most`,
  `SELECT 'reflection' AS kind, r.id, r.revision || '|' || ${BOOKS("reflection_evidence v JOIN note n ON n.id = v.note_id JOIN book b ON b.id = n.book_id WHERE v.reflection_id = r.id")} AS stamp FROM reflection r WHERE +r.owner_id = @owner
    AND r.id > @after ORDER BY r.id LIMIT @most`,
  `SELECT 'book' AS kind, b.id, b.revision || '.' || b.updated_at || '|' || ${TAGS("book_tag", "book_id", "b.id")} AS stamp
    FROM book b WHERE +b.owner_id = @owner AND b.hidden_at IS NULL
    AND b.id > @after ORDER BY b.id LIMIT @most`,
];
/** Read this many at a time, so a save never waits for the whole library. */
const STAMPS_AT_ONCE = 500;

export function* stampsOf(app: App): Generator<Stamp[]> {
  for (const select of STAMPS) {
    let after = "";
    for (;;) {
      const page = app.library.sqlite
        .prepare(select)
        .all({ owner: app.ownerId, after, most: STAMPS_AT_ONCE }) as Stamp[];
      if (page.length) yield page.map((row) => ({ ...row, stamp: String(row.stamp) }));
      if (page.length < STAMPS_AT_ONCE) break;
      after = page.at(-1)!.id;
    }
  }
}

type Row = Record<string, string | null>;
const passages = (text: string | null | undefined, isThought = false): Passage[] =>
  passagesOf(text ?? "").map((one) => ({ text: one, isThought }));
const bookOf = (row: Row) =>
  row.bookId && !row.bookHidden ? [{ id: row.bookId, title: row.title!, author: row.author! }] : [];
const sourceOf = (row: Row) =>
  [
    row.bookId
      ? row.bookHidden
        ? `A hidden ${wordsFor(row.medium as Medium).noun}`
        : [row.author, row.title].filter(Boolean).join(", ")
      : row.attribution,
    describePlace(row.chapter ?? "", row.page ?? "", (row.medium as Medium | null) ?? "book"),
  ]
    .filter(Boolean)
    .join(", ");

const mediumOf = (row: Row) =>
  row.medium && !row.bookHidden
    ? { medium: row.medium as Medium, form: storedKind(row.medium as Medium, row.facts!) }
    : {};

/** Read one record. Returns null when it was deleted, moved to Trash or hidden. */
export function readRecord(app: App, kind: RecordKind, id: string): LiveRecord | null {
  const { sqlite } = app.library;
  const get = (query: string) => sqlite.prepare(query).get({ owner: app.ownerId, id }) as Row | undefined;
  const all = (query: string) => sqlite.prepare(query).all({ owner: app.ownerId, id }) as Row[];
  const tags = (table: string, column: string) =>
    all(
      `SELECT t.name FROM ${table} j JOIN tag t ON t.id = j.tag_id WHERE j.${column} = @id ORDER BY t.name`,
    ).map((row) => row.name!);
  const SOURCE =
    "n.kind, n.chapter, n.page, n.attribution, n.book_id AS bookId, b.title, b.author, b.medium, b.facts, b.hidden_at AS bookHidden";
  if (kind === "note") {
    const row = get(
      `SELECT n.text, n.commentary, ${SOURCE} FROM note n LEFT JOIN book b ON b.id = n.book_id WHERE n.id = @id AND n.owner_id = @owner AND n.trashed_at IS NULL`,
    );
    if (!row) return null;
    const about = all(
      "SELECT b.id, b.title, b.author, j.part FROM note_book j JOIN book b ON b.id = j.book_id WHERE j.note_id = @id AND b.hidden_at IS NULL",
    ) as unknown as LiveRecord["books"];
    const noteKind = row.kind as NoteKind;
    return {
      kind,
      id,
      root: { kind: "note", id },
      label: kindLabel(noteKind),
      source: sourceOf(row),
      place: noteKind,
      isPrivate: noteKind === "anecdote",
      ...mediumOf(row),
      books: [...bookOf(row), ...about],
      tags: tags("note_tag", "note_id"),
      passages: [...passages(row.text), ...passages(row.commentary, noteKind === "quote")],
      quote: noteKind === "quote" ? row.text! : null,
    };
  }
  if (kind === "highlight") {
    const row = get(
      `SELECT h.note_id AS noteId, h.text, h.comment, ${SOURCE} FROM highlight h JOIN note n ON n.id = h.note_id LEFT JOIN book b ON b.id = n.book_id WHERE h.id = @id AND h.owner_id = @owner AND h.unplaced = 0 AND n.trashed_at IS NULL`,
    );
    if (!row) return null;
    return {
      kind,
      id,
      root: { kind: "note", id: row.noteId! },
      label: "Highlight",
      source: sourceOf(row),
      place: "quote",
      isPrivate: row.kind === "anecdote",
      ...mediumOf(row),
      books: bookOf(row),
      tags: [],
      passages: [...passages(row.text), ...passages(row.comment, true)],
      quote: row.text!,
    };
  }
  if (kind === "essay") {
    const row = get(
      "SELECT title, type, content FROM essay WHERE id = @id AND owner_id = @owner AND trashed_at IS NULL",
    );
    if (!row) return null;
    let words = "";
    try {
      words = ownWords(asDoc(JSON.parse(row.content!))).join("\n");
    } catch {
      // A damaged essay has its own page that explains it. Its title can still be found.
    }
    return {
      kind,
      id,
      root: { kind, id },
      label: typeLabel(row.type ?? null) || "Essay",
      source: displayTitle(row.title!),
      place: "essay",
      isPrivate: false,
      books: all(
        `SELECT b.id, b.title, b.author FROM book b WHERE b.hidden_at IS NULL AND b.id IN
          (SELECT book_id FROM essay_book WHERE essay_id = @id UNION SELECT book_id FROM essay_citation WHERE essay_id = @id AND used)`,
      ) as unknown as LiveRecord["books"],
      tags: tags("essay_tag", "essay_id"),
      passages: words ? passages(words) : passages(row.title),
      quote: null,
    };
  }
  if (kind === "reflection") {
    const row = get(
      `SELECT claim, question, text, from_anecdote OR EXISTS (SELECT 1 FROM note n WHERE n.kind = 'anecdote' AND
        (n.id = r.note_id OR n.id IN (SELECT note_id FROM reflection_evidence WHERE reflection_id = r.id))) AS isPrivate
        FROM reflection r WHERE id = @id AND owner_id = @owner`,
    );
    if (!row) return null;
    return {
      kind,
      id,
      root: { kind, id },
      label: "Reflection",
      source: row.question ?? "",
      place: "reflection",
      isPrivate: Boolean(row.isPrivate),
      books: all(
        `SELECT DISTINCT b.id, b.title, b.author FROM reflection_evidence e JOIN note n ON n.id = e.note_id JOIN book b ON b.id = n.book_id
          WHERE e.reflection_id = @id AND b.hidden_at IS NULL`,
      ) as unknown as LiveRecord["books"],
      tags: [],
      passages: [...passages(row.claim), ...passages(row.text)],
      quote: null,
    };
  }
  const row = get(
    "SELECT title, author, medium, facts, genre, series, description, reflection FROM book WHERE id = @id AND owner_id = @owner AND hidden_at IS NULL",
  );
  if (!row) return null;
  return {
    kind,
    id,
    root: { kind, id },
    label: storedKind(row.medium as Medium, row.facts!),
    ...mediumOf(row),
    source: [row.author, row.title].filter(Boolean).join(", "),
    place: "book",
    isPrivate: false,
    books: [{ id, title: row.title!, author: row.author! }],
    tags: [
      ...tags("book_tag", "book_id"),
      ...(row.genre ? [row.genre] : []),
      ...(row.series ? [row.series] : []),
    ],
    passages: [
      ...(row.description ? passages(row.description) : passages(row.title)),
      ...passages(row.reflection, true),
    ],
    quote: null,
  };
}

/** Words that lead to a record without being in its text. */
export const aboutOf = ({ source, books, tags }: LiveRecord): string =>
  [source, ...books.flatMap(({ title, author, part = "" }) => [title, author, part]), ...tags].join("\n");
