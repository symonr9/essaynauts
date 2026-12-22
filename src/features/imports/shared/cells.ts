import { calendarDate, cleanTag, MAX_NEW_TAGS, MAX_TAG, tagKey } from "@/features/library/shared/library";
import { CsvError, type CsvRow } from "./csv";
import { type Incoming, MAX_SHELVES } from "./imports";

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
export const text = (value: string, limit: number) =>
  value
    .replace(/\s+/g, " ")
    .replace(/\p{Cc}/gu, "")
    .trim()
    .slice(0, limit) || null;
export const canBeSeen = (value: string) => /[\p{L}\p{N}\p{P}\p{S}]/u.test(value);

export function whole(value: string, min: number, max: number): number | null {
  const number = Number(value.trim());
  return value.trim() && Number.isInteger(number) && number >= min && number <= max ? number : null;
}

export function dateOf(value: string): string | null {
  const date = value.trim().replace(/\//g, "-");
  return calendarDate.safeParse(date).success ? date : null;
}

/** Names in one cell become tags, as the reader or the service wrote them. */
export function tagsOf(value: string, isTag: (name: string) => boolean = () => true): string[] {
  const names = value
    .split(",")
    .map((name) => cleanTag(text(name, 200) ?? ""))
    .filter((name) => name && name.length <= MAX_TAG && isTag(name));
  return [...new Map(names.map((name) => [tagKey(name), name])).values()].slice(0, MAX_NEW_TAGS);
}

/** Keep the shelves used most when a file names more than the tag list can hold comfortably. */
export function keepUsual(rows: ParsedRow[]) {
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

export const BAD_ROW = "This row has a different number of columns from the first row.";
export const NO_TITLE = "The Title column is empty.";

/** Where each named column is. A missing or repeated one that matters stops the file. */
export function columnsOf<Column extends string>(
  rows: CsvRow[],
  names: Record<Column, string>,
  required: NoInfer<Column>[],
): { width: number; cell: (cells: string[], column: Column) => string } {
  const header = rows[0]!.cells.map((cell) => cell.trim().toLowerCase());
  const position = {} as Record<Column, number>;
  for (const [column, name] of Object.entries<string>(names)) {
    const wanted = name.toLowerCase();
    position[column as Column] = header.indexOf(wanted);
    if (header.indexOf(wanted) !== header.lastIndexOf(wanted)) throw new HeaderError([name]);
  }
  const absent = required.filter((column) => position[column] === -1);
  if (absent.length) throw new HeaderError(absent.map((column) => names[column]));
  if (rows.length === 1) throw new CsvError("empty");
  return {
    width: header.length,
    cell: (cells, column) => (position[column] === -1 ? "" : cells[position[column]]!),
  };
}

/** What a row says when a source has nothing for a field. */
export const NOTHING_SAID = {
  author: "",
  shelf: null,
  status: null,
  rating: null,
  finishedOn: null,
  readCount: null,
  isbn: null,
  otherIsbn: null,
  binding: null,
  publisher: null,
  year: null,
  pages: null,
} satisfies Partial<Incoming>;
