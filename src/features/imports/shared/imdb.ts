import type { Medium } from "@/features/library/shared/media";
import {
  BAD_ROW,
  canBeSeen,
  columnsOf,
  keepUsual,
  NO_TITLE,
  NOTHING_SAID,
  type ParsedRow,
  tagsOf,
  text,
  whole,
} from "./cells";
import type { CsvRow } from "./csv";

const COLUMNS = {
  id: "Const",
  title: "Title",
  type: "Title Type",
  rating: "Your Rating",
  runtime: "Runtime (mins)",
  year: "Year",
  genres: "Genres",
  directors: "Directors",
} as const;
type Column = keyof typeof COLUMNS;

/** What IMDb calls each kind, now and in older files, without spaces or capitals. */
const KINDS: Record<string, Medium> = {
  movie: "film",
  tvmovie: "film",
  short: "film",
  tvshort: "film",
  tvspecial: "film",
  video: "film",
  tvseries: "show",
  tvminiseries: "show",
  videogame: "game",
};
const SHELF: Record<Medium, string> = {
  book: "Books",
  film: "Movies",
  show: "TV shows",
  game: "Games",
  article: "Articles",
  talk: "Talks",
};

/** Read ratings, or a list, exported from IMDb. A rated title counts as finished. */
export function readImdb(rows: CsvRow[]): ParsedRow[] {
  const { width, cell: at } = columnsOf(rows, COLUMNS, ["id", "title", "type"]);
  const read = rows.slice(1).map(({ line, cells }): ParsedRow => {
    if (cells.length !== width) return { line, incoming: null, problem: BAD_ROW };
    const cell = (column: Column) => at(cells, column);
    const title = text(cell("title"), 500);
    if (!title || !canBeSeen(title)) return { line, incoming: null, problem: NO_TITLE };
    const type = cell("type")
      .toLowerCase()
      .replace(/[^a-z]/g, "");
    if (type === "tvepisode") {
      const problem = "This is a single episode. A TV show is one entry in the library.";
      return { line, incoming: null, problem };
    }
    const medium = Object.hasOwn(KINDS, type) ? KINDS[type]! : null;
    if (!medium) return { line, incoming: null, problem: "The Title Type column names something else." };
    const id = cell("id").trim();
    const year = whole(cell("year"), 1, 9999);
    const rating = whole(cell("rating"), 1, 10);
    const runtime = whole(cell("runtime"), 1, 10_000);
    return {
      line,
      problem: null,
      incoming: {
        ...NOTHING_SAID,
        medium,
        sourceKey: /^tt\d{1,12}$/.test(id) ? `imdb:${id}` : `imdb:${title.toLowerCase()}|${year ?? ""}`,
        title,
        author: medium === "game" ? "" : (text(cell("directors"), 300) ?? ""),
        shelf: SHELF[medium],
        // The date in the file says when it was rated, not when it was watched, so it is left out.
        status: rating === null ? null : "finished",
        rating: rating === null ? null : rating / 2,
        firstYear: year,
        tags: tagsOf(cell("genres")),
        ...(runtime && medium !== "game" ? { facts: { runtime } } : {}),
      },
    };
  });
  keepUsual(read);
  return read;
}
