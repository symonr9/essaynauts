import { cleanIsbn, isIsbn, type Status } from "@/features/library/shared/library";
import {
  BAD_ROW,
  canBeSeen,
  columnsOf,
  dateOf,
  keepUsual,
  NO_TITLE,
  type ParsedRow,
  tagsOf,
  text,
  whole,
} from "./cells";
import type { CsvRow } from "./csv";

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

/** Goodreads wraps an ISBN as ="0441172717" so that spreadsheets keep its leading zeros. */
function isbnOf(value: string): string | null {
  const cleaned = cleanIsbn(value.replace(/^=?"?|"$/g, ""));
  return isIsbn(cleaned) ? cleaned : null;
}

/** Turn rows of a Goodreads export into values Essaynauts understands. Anything unclear stays unknown. */
export function readGoodreads(rows: CsvRow[]): ParsedRow[] {
  const { width, cell: at } = columnsOf(rows, COLUMNS, REQUIRED);

  const read = rows.slice(1).map(({ line, cells }): ParsedRow => {
    if (cells.length !== width) return { line, incoming: null, problem: BAD_ROW };
    const cell = (column: Column) => at(cells, column);
    const title = text(cell("title"), 500);
    if (!title || !canBeSeen(title)) return { line, incoming: null, problem: NO_TITLE };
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
        tags: tagsOf(cell("shelves"), (name) => !Object.hasOwn(SHELF_STATUS, name)),
        pages: whole(cell("pages"), 1, 100_000),
      },
    };
  });
  keepUsual(read);
  return read;
}
