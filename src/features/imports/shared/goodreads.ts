import {
  calendarDate,
  cleanIsbn,
  cleanTag,
  isIsbn,
  MAX_NEW_TAGS,
  MAX_TAG,
  type Status,
  tagKey,
} from "@/features/library/shared/library";
import { CsvError, type CsvRow } from "./csv";
import { type Incoming, MAX_SHELVES } from "./imports";

const COLUMNS = {
  id: "Book Id",
  title: "Title",
  author: "Author",
  isbn: "ISBN",
  isbn13: "ISBN13",
  rating: "My Rating",
  publisher: "Publisher",
  binding: "Binding",
  pages: "Number of Pages",
  year: "Year Published",
  firstYear: "Original Publication Year",
  dateRead: "Date Read",
  shelf: "Exclusive Shelf",
  shelves: "Bookshelves",
  readCount: "Read Count",
} as const;
type Column = keyof typeof COLUMNS;
const REQUIRED: Column[] = ["title", "author"];

const SHELF_STATUS: Record<string, Status> = {
  read: "finished",
  "currently-reading": "reading",
  "to-read": "unread",
};

export class HeaderError extends Error {
  constructor(readonly columns: string[]) {
    super("columns");
    this.name = "HeaderError";
  }
}

export interface ParsedRow {
  line: number;
  incoming: Incoming | null;
  /** Why a row cannot be used. Names the column and never repeats its text. */
  problem: string | null;
}

/** Drop characters that cannot be shown, such as a bell, and keep the words on one line. */
const text = (value: string, limit: number) =>
  value
    .replace(/\s+/g, " ")
    .replace(/\p{Cc}/gu, "")
    .trim()
    .slice(0, limit) || null;
const canBeSeen = (value: string) => /[\p{L}\p{N}\p{P}\p{S}]/u.test(value);

function whole(value: string, min: number, max: number): number | null {
  const number = Number(value.trim());
  return value.trim() && Number.isInteger(number) && number >= min && number <= max ? number : null;
}

/** Goodreads wraps an ISBN as ="0441172717" so that spreadsheets keep its leading zeros. */
function isbnOf(value: string): string | null {
  const cleaned = cleanIsbn(value.replace(/^=?"?|"$/g, ""));
  return isIsbn(cleaned) ? cleaned : null;
}

function dateOf(value: string): string | null {
  const date = value.trim().replace(/\//g, "-");
  return calendarDate.safeParse(date).success ? date : null;
}

/** Shelves become tags, as the reader named them. The three that say how far they are become the reading status. */
function tagsOf(value: string): string[] {
  const names = value
    .split(",")
    .map((name) => cleanTag(text(name, 200) ?? ""))
    .filter((name) => name && name.length <= MAX_TAG && !Object.hasOwn(SHELF_STATUS, name));
  return [...new Map(names.map((name) => [tagKey(name), name])).values()].slice(0, MAX_NEW_TAGS);
}

/** Turn rows of a Goodreads export into values Essaynauts understands. Anything unclear stays unknown. */
export function readGoodreads(rows: CsvRow[]): ParsedRow[] {
  const header = rows[0]!.cells.map((cell) => cell.trim().toLowerCase());
  const position = {} as Record<Column, number>;
  for (const [column, name] of Object.entries(COLUMNS)) {
    const wanted = name.toLowerCase();
    position[column as Column] = header.indexOf(wanted);
    if (header.indexOf(wanted) !== header.lastIndexOf(wanted)) throw new HeaderError([name]);
  }
  const absent = REQUIRED.filter((column) => position[column] === -1);
  if (absent.length) throw new HeaderError(absent.map((column) => COLUMNS[column]));
  if (rows.length === 1) throw new CsvError("empty");

  const read = rows.slice(1).map(({ line, cells }): ParsedRow => {
    if (cells.length !== header.length) {
      return {
        line,
        incoming: null,
        problem: "This row has a different number of columns from the first row.",
      };
    }
    const cell = (column: Column) => (position[column] === -1 ? "" : cells[position[column]]!);
    const title = text(cell("title"), 500);
    if (!title || !canBeSeen(title)) return { line, incoming: null, problem: "The Title column is empty." };
    const author = text(cell("author"), 300) ?? "";
    const id = cell("id").trim();
    const isbns = [isbnOf(cell("isbn13")), isbnOf(cell("isbn"))].filter((isbn) => isbn !== null);
    const shelf = text(cell("shelf"), 200);
    const key = /^\d{1,20}$/.test(id)
      ? `id:${id}`
      : isbns.length
        ? `isbn:${isbns[0]}`
        : `title:${title.toLowerCase()}|${author.toLowerCase()}`;
    return {
      line,
      problem: null,
      incoming: {
        sourceKey: key,
        title,
        author,
        shelf,
        status: shelf && Object.hasOwn(SHELF_STATUS, shelf) ? SHELF_STATUS[shelf]! : null,
        // Goodreads writes 0 for a book without a rating.
        rating: whole(cell("rating"), 1, 5),
        finishedOn: dateOf(cell("dateRead")),
        readCount: whole(cell("readCount"), 1, 999),
        isbn: isbns[0] ?? null,
        otherIsbn: isbns[1] ?? null,
        binding: text(cell("binding"), 100),
        publisher: text(cell("publisher"), 200),
        year: whole(cell("year"), 1, 9999),
        firstYear: whole(cell("firstYear"), 1, 9999),
        tags: tagsOf(cell("shelves")),
        pages: whole(cell("pages"), 1, 100_000),
      },
    };
  });
  keepUsual(read);
  return read;
}

/** Keep the shelves used most when a file names more than the tag list can hold comfortably. */
function keepUsual(rows: ParsedRow[]) {
  const uses = new Map<string, number>();
  for (const { incoming } of rows)
    for (const name of incoming?.tags ?? []) uses.set(tagKey(name), (uses.get(tagKey(name)) ?? 0) + 1);
  if (uses.size <= MAX_SHELVES) return;
  const usual = new Set(
    [...uses]
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_SHELVES)
      .map(([key]) => key),
  );
  for (const { incoming } of rows)
    if (incoming?.tags) incoming.tags = incoming.tags.filter((name) => usual.has(tagKey(name)));
}
