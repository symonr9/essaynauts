import "server-only";
import { type SQL, sql, type SQLWrapper } from "drizzle-orm";
import { AppError } from "../errors";

/** Compare words without case or accents. SQLite's own lower() only knows the English alphabet. */
export const fold = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

export const contains = (column: SQLWrapper, search: string) =>
  sql`instr(fold(${column}), ${fold(search)}) > 0`;

/**
 * A condition that never picks the index. One reader owns every row here, but SQLite expects an owner to match about ten,
 * so it would rather read all of theirs than look up the few that another condition names.
 */
export const checked = (column: SQLWrapper, value: string) => sql`+${column} = ${value}`;

/** The direction a list was asked for. Without one, each sort keeps its own. */
export function readDown(query: URLSearchParams): boolean | undefined {
  const dir = query.get("dir");
  if (dir === null) return undefined;
  if (dir !== "asc" && dir !== "desc") {
    throw new AppError("invalid_input", 400, "Choose an order from the list.");
  }
  return dir === "desc";
}

/** The numbered page a list was asked for. Anything else is the first. */
export function readPage(query: URLSearchParams): number {
  const page = Number(query.get("page"));
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

/** Continue a list after the last item shown. Works with any single sort value plus an ID. */
export function readCursor(
  cursor: string | null,
  by: SQLWrapper,
  id: SQLWrapper,
  down: boolean,
): SQL | undefined {
  if (!cursor) return undefined;
  let last: unknown;
  try {
    last = JSON.parse(cursor);
  } catch {
    last = null;
  }
  const valid =
    Array.isArray(last) &&
    last.length === 2 &&
    ["string", "number"].includes(typeof last[0]) &&
    typeof last[1] === "string";
  if (!valid) throw new AppError("invalid_input", 400, "Reload the list, then try again.");
  const [key, lastId] = last as [string | number, string];
  return down ? sql`(${by}, ${id}) < (${key}, ${lastId})` : sql`(${by}, ${id}) > (${key}, ${lastId})`;
}

/** Split a page from the one extra row that shows whether more follow. */
export function pageOf<Row extends { id: string; key: unknown }>(
  rows: Row[],
  size: number,
): { items: Omit<Row, "key">[]; next: string | null } {
  const shown = rows.slice(0, size);
  const last = shown.at(-1);
  return {
    items: shown.map((row) => {
      const { key, ...item } = row;
      void key;
      return item;
    }),
    next: rows.length > size && last ? JSON.stringify([last.key, last.id]) : null,
  };
}
