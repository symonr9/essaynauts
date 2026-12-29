import { HeaderError, type ParsedRow } from "./cells";
import type { CsvRow } from "./csv";
import { readGoodreads } from "./goodreads";
import { readImdb } from "./imdb";
import { type ImportSource, SOURCES } from "./imports";
import { readLetterboxd } from "./letterboxd";

/** A column that only one service writes. */
const MARKS: [string, Exclude<ImportSource, "goodreads">][] = [
  ["letterboxd uri", "letterboxd"],
  ["const", "imdb"],
];
const READERS: Record<ImportSource, (rows: CsvRow[]) => ParsedRow[]> = {
  goodreads: readGoodreads,
  letterboxd: readLetterboxd,
  imdb: readImdb,
};

export class UnknownFile extends Error {}

/** Work out which service wrote the file from its first row, and read it. */
export function readExport(rows: CsvRow[]): { source: ImportSource; rows: ParsedRow[] } {
  const header = new Set(rows[0]!.cells.map((cell) => cell.trim().toLowerCase()));
  const source = MARKS.find(([column]) => header.has(column))?.[1] ?? "goodreads";
  try {
    return { source, rows: READERS[source](rows) };
  } catch (error) {
    if (!(error instanceof HeaderError)) throw error;
    const columns = error.columns.join(" and ");
    throw new UnknownFile(
      source === "letterboxd" && columns === "Rating"
        ? "This Letterboxd file has no ratings or dates. Choose ratings.csv or diary.csv."
        : `This doesn’t look like a file from ${SOURCES[source].name}. Check the ${columns} column.`,
    );
  }
}
