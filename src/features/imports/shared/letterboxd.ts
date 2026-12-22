import {
  BAD_ROW,
  canBeSeen,
  columnsOf,
  dateOf,
  HeaderError,
  keepUsual,
  NO_TITLE,
  NOTHING_SAID,
  type ParsedRow,
  tagsOf,
  text,
  whole,
} from "./cells";
import type { CsvRow } from "./csv";
import type { Incoming } from "./imports";

const COLUMNS = {
  title: "Name",
  year: "Year",
  link: "Letterboxd URI",
  rating: "Rating",
  watched: "Watched Date",
  tags: "Tags",
} as const;

/** Letterboxd gives half stars, as Essaynauts does. */
function ratingOf(value: string): number | null {
  const rating = Number(value.trim());
  return value.trim() && Number.isInteger(rating * 2) && rating >= 0.5 && rating <= 5 ? rating : null;
}

/**
 * Read ratings.csv or diary.csv. Both name a film by its title and year, so the second file adds to what the first one
 * brought. A diary has one row for each viewing, which becomes one film with a count and its latest date.
 */
export function readLetterboxd(rows: CsvRow[]): ParsedRow[] {
  const header = rows[0]!.cells.map((cell) => cell.trim().toLowerCase());
  const isDiary = header.includes("watched date");
  // The other files of the export look alike, and a list of films to watch must not arrive as watched.
  if (!isDiary && !header.includes("rating")) throw new HeaderError([COLUMNS.rating]);
  const { width, cell } = columnsOf(rows, COLUMNS, ["title", "year", "link"]);
  const films = new Map<string, { line: number; incoming: Incoming; link: string }>();
  const failed: ParsedRow[] = [];
  for (const { line, cells } of rows.slice(1)) {
    const title = cells.length === width ? text(cell(cells, "title"), 500) : null;
    if (!title || !canBeSeen(title)) {
      failed.push({ line, incoming: null, problem: cells.length === width ? NO_TITLE : BAD_ROW });
      continue;
    }
    const year = whole(cell(cells, "year"), 1, 9999);
    const link = cell(cells, "link").trim().slice(0, 200);
    const name = `letterboxd:${title.toLowerCase()}|${year ?? ""}`;
    const before = films.get(name);
    const finishedOn = dateOf(cell(cells, "watched"));
    const tags = tagsOf(cell(cells, "tags"));
    if (before && isDiary) {
      const { incoming } = before;
      incoming.readCount = Math.min(999, incoming.readCount! + 1);
      // Dates in this form sort by themselves.
      if (finishedOn && finishedOn > (incoming.finishedOn ?? "")) incoming.finishedOn = finishedOn;
      incoming.tags = tagsOf([...incoming.tags!, ...tags].join(","));
      continue;
    }
    // Two films can share a title and a year. The link then tells them apart.
    // Both then go by it, so their order in a later file makes no difference.
    let sourceKey = name;
    if (before) {
      before.incoming.sourceKey = before.link === link ? before.incoming.sourceKey : `${name}|${before.link}`;
      sourceKey = before.link === link ? before.incoming.sourceKey : `${name}|${link}`;
    }
    const at = films.has(sourceKey) ? `${sourceKey}|${line}` : sourceKey;
    films.set(at, {
      line,
      link,
      incoming: {
        ...NOTHING_SAID,
        medium: "film",
        sourceKey,
        title,
        status: "finished",
        // A diary keeps the rating of each day. The current one is in ratings.csv.
        rating: isDiary ? null : ratingOf(cell(cells, "rating")),
        finishedOn: isDiary ? finishedOn : null,
        readCount: isDiary ? 1 : null,
        firstYear: year,
        tags,
      },
    });
  }
  const read = [
    ...failed,
    ...[...films.values()].map(({ line, incoming }) => ({ line, incoming, problem: null })),
  ].sort((a, b) => a.line - b.line);
  keepUsual(read);
  return read;
}
