import "server-only";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { book } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { cleanIsbn, isIsbn } from "@/features/library/shared/library";
import { cleanImage, type CleanImage } from "@/features/essays/server/images";
import { getSettings } from "@/features/settings/server/settings";
import {
  type Found,
  type FoundDetails,
  type FoundEdition,
  type FoundPage,
  MAX_PAGES,
  PAGE_RESULTS,
  WORK_KEY,
} from "../shared/lookup";
import { clean, readDescription, readEdition, readSeriesOf, readSubjects, whole } from "./describe";
import { matchLibrary } from "./match";
import {
  deadline,
  detailsOf,
  forgetResults,
  get,
  getRecord,
  OFFERED,
  offerWorks,
  problems,
  ready,
  searchOf,
  searchTurn,
  type Service,
  stateOf,
  stillOn,
  trim,
  turnOf,
} from "./service";

const FIELDS = [
  "key,title,author_name,first_publish_year,cover_i,number_of_pages_median,edition_count",
  "series_name,series_position",
  // The one edition that fits the search best.
  "editions,editions.key,editions.isbn,editions.publisher,editions.publish_date,editions.language",
].join(",");
const COVER_BYTES = 5 * 1024 * 1024;
/** Covers are small. A larger picture is refused before the page has to draw it. */
export const MAX_COVER_SIDE = 3000;
const COVERS_AT_ONCE = 6;
/** Covers the picker can show for one work. */
const MOST_COVERS = 48;
const CACHE_ENTRIES = 200;
const CACHE_BYTES = 32 * 1024 * 1024;
const EDITION_KEY = /^\/books\/OL[1-9]\d{0,11}M$/;

const noCover = () => new AppError("not_found", 404, "Open Library has no cover for this book.");
const unknownCover = () => new AppError("not_found", 404, "That cover is not in your latest search.");

/** What a search already said about a work, kept until the reader picks it. */
interface Offered {
  editionKey: string | null;
  edition: FoundEdition;
  series: string | null;
  seriesPlace: number | null;
}

export const OPEN_LIBRARY: Service = {
  id: "openlibrary",
  name: "Open Library",
  noun: "book",
  origins: ({ search, covers }) => [search, covers],
  // Records come only from Open Library. Its cover service passes pictures on to the archive.
  allows: ({ hostname }, isPicture) =>
    hostname === "openlibrary.org" ||
    (isPicture &&
      (hostname === "covers.openlibrary.org" ||
        hostname === "archive.org" ||
        /^[a-z0-9-]+(\.[a-z0-9-]+)*\.archive\.org$/.test(hostname))),
  // The address goes only to Open Library itself, not to the archive that stores the pictures.
  contact: ({ hostname }) =>
    hostname === "openlibrary.org" || hostname.endsWith(".openlibrary.org") || hostname === "127.0.0.1",
  spacing: 1000,
};
const { unreadable } = problems(OPEN_LIBRARY);

/** Pictures for one running library. */
interface Pictures {
  covers: Map<number, CleanImage>;
  cachedBytes: number;
  loading: Map<number, Promise<CleanImage>>;
  running: number;
  queue: (() => void)[];
  offered: Set<number>;
}
const pictures = new WeakMap<App, Pictures>();
function picturesOf(app: App): Pictures {
  let state = pictures.get(app);
  if (!state) {
    state = {
      covers: new Map(),
      cachedBytes: 0,
      loading: new Map(),
      running: 0,
      queue: [],
      offered: new Set(),
    };
    pictures.set(app, state);
  }
  return state;
}

/** Forget covers and details when the reader turns search off, so nothing fetched earlier is still served. */
export function forgetLookups(app: App): void {
  forgetResults(app);
  const state = picturesOf(app);
  state.covers.clear();
  state.cachedBytes = 0;
  state.offered.clear();
}

/** Let the page ask for these covers. */
function offer(app: App, covers: (number | null)[]) {
  const { offered } = picturesOf(app);
  for (const id of covers) {
    if (id === null) continue;
    offered.delete(id);
    offered.add(id);
  }
  trim(offered, OFFERED);
}

const reply = z.object({ numFound: z.number().optional(), docs: z.array(z.unknown()).max(1000) });

interface Result {
  found: Omit<Found, "inLibrary">;
  offered: Offered;
}

function readResult(doc: unknown): Result | null {
  if (typeof doc !== "object" || doc === null) return null;
  const item = doc as Record<string, unknown>;
  const key = typeof item.key === "string" && WORK_KEY.test(item.key) ? item.key : null;
  const title = clean(item.title, 500);
  if (!key || !title) return null;
  const authors = (Array.isArray(item.author_name) ? item.author_name : [])
    .map((name) => clean(name, 100))
    .filter(Boolean)
    .slice(0, 5);
  const editions = (item.editions as { docs?: unknown } | null | undefined)?.docs;
  const best = (Array.isArray(editions) ? editions[0] : null) as { key?: unknown } | null | undefined;
  return {
    found: {
      key,
      title,
      authors,
      year: whole(item.first_publish_year, 0, 9999),
      pages: whole(item.number_of_pages_median, 1, 100_000),
      coverId: whole(item.cover_i, 1, 9_999_999_999),
      editions: whole(item.edition_count, 0, 1_000_000),
    },
    offered: {
      editionKey: typeof best?.key === "string" && EDITION_KEY.test(best.key) ? best.key : null,
      edition: readEdition(best, isIsbn),
      ...readSeriesOf(item),
    },
  };
}

export async function searchBooks(app: App, text: string, page = 1): Promise<FoundPage> {
  ready(app, OPEN_LIBRARY);
  const url = new URL("/search.json", app.network.search!);
  const isbn = cleanIsbn(text);
  if (isIsbn(isbn)) url.searchParams.set("isbn", isbn);
  else url.searchParams.set("q", text);
  url.searchParams.set("fields", FIELDS);
  url.searchParams.set("limit", String(PAGE_RESULTS));
  if (page > 1) url.searchParams.set("offset", String((page - 1) * PAGE_RESULTS));
  const body = await searchOf(app, OPEN_LIBRARY, url);
  const parsed = reply.safeParse(body).data;
  if (!parsed) throw unreadable();
  const docs = parsed.docs.slice(0, PAGE_RESULTS);
  const read = docs.map(readResult).filter((result) => result !== null);
  const results = read.map(({ found }) => found);
  offer(
    app,
    results.map((result) => result.coverId),
  );
  offerWorks(app, OPEN_LIBRARY, new Map(read.map(({ found, offered }) => [found.key, offered])));
  const total = whole(parsed.numFound, 0, 1e9) ?? results.length;
  const more = docs.length === PAGE_RESULTS && page < MAX_PAGES && page * PAGE_RESULTS < total;
  return { total, results: matchLibrary(app, "book", results), next: more ? page + 1 : null };
}

/** Read one record by its key. A work that was merged into another names the one that replaced it. */
async function record(app: App, start: string, pattern: RegExp, signal: AbortSignal) {
  let key = start;
  for (let hop = 0; hop < 3; hop++) {
    const item = await getRecord(app, OPEN_LIBRARY, new URL(`${key}.json`, app.network.search!), signal);
    if ((item.type as { key?: unknown } | undefined)?.key !== "/type/redirect") return item;
    if (typeof item.location !== "string" || !pattern.test(item.location)) throw unreadable();
    key = item.location;
  }
  throw unreadable();
}

/** The covers a work lists. Open Library writes -1 for one it removed. */
const readCovers = (work: Record<string, unknown> | null): number[] =>
  [
    ...new Set(
      (Array.isArray(work?.covers) ? work.covers.slice(0, 500) : [])
        .map((id) => whole(id, 1, 9_999_999_999))
        .filter((id) => id !== null),
    ),
  ].slice(0, MOST_COVERS);

/** The covers of a book that is already in the library, asked for when the reader opens the picker. */
export async function workCovers(app: App, key: string): Promise<{ covers: number[] }> {
  if (!getSettings(app).bookSearch) forgetLookups(app);
  ready(app, OPEN_LIBRARY);
  // Only for a book in the library or a recent result, so the page cannot ask the server for any record.
  const isKnown =
    stateOf(app, OPEN_LIBRARY).works.has(key) ||
    app.db
      .select({ id: book.id })
      .from(book)
      .where(and(eq(book.ownerId, app.ownerId), eq(book.lookupKey, key)))
      .get();
  if (!isKnown) throw new AppError("not_found", 404, "Search for the book again to see its covers.");
  const turn = turnOf(app);
  const done = await searchTurn(app, OPEN_LIBRARY);
  let covers: number[];
  try {
    covers = readCovers(await record(app, key, WORK_KEY, deadline(app)));
  } finally {
    done();
  }
  stillOn(app, OPEN_LIBRARY, turn);
  offer(app, covers);
  return { covers };
}

/** Everything useful Open Library says about one result, for the form that adds the book. */
export async function bookDetails(app: App, key: string): Promise<FoundDetails> {
  return detailsOf(app, OPEN_LIBRARY, key, async (known: Offered, signal) => {
    let work: Record<string, unknown> | null = null;
    let edition: Record<string, unknown> | null = null;
    let failure: unknown = null;
    // The two halves stand alone, so one that fails leaves the other useful.
    try {
      work = await record(app, key, WORK_KEY, signal);
    } catch (error) {
      failure = error;
    }
    if (known.editionKey) {
      try {
        edition = await record(app, known.editionKey, EDITION_KEY, signal);
      } catch (error) {
        failure ??= error;
      }
    }
    if (!work && !edition) throw failure;
    const own = readEdition(edition, isIsbn);
    const { tags, genre } = readSubjects(work?.subjects);
    const covers = readCovers(work);
    offer(app, covers);
    return {
      covers,
      description: readDescription(work?.description) ?? readDescription(edition?.description),
      genre,
      series: known.series,
      seriesPlace: known.seriesPlace,
      tags,
      edition: {
        isbn: known.edition.isbn ?? own.isbn,
        binding: own.binding,
        publisher: own.publisher ?? known.edition.publisher,
        year: own.year ?? known.edition.year,
        pages: own.pages,
        language: own.language ?? known.edition.language,
      },
      partial: failure !== null,
    };
  });
}

/** Run at most COVERS_AT_ONCE at a time. A finished slot passes straight to the next waiter, so none is lost. */
async function oneAtATime<T>(state: Pictures, work: () => Promise<T>): Promise<T> {
  if (state.running >= COVERS_AT_ONCE) await new Promise<void>((resolve) => state.queue.push(resolve));
  else state.running++;
  try {
    return await work();
  } finally {
    const next = state.queue.shift();
    if (next) next();
    else state.running--;
  }
}

/** A cleaned medium-sized cover. Only covers of recently shown results are fetched. */
export async function lookupCover(app: App, id: number): Promise<CleanImage> {
  if (!getSettings(app).bookSearch) forgetLookups(app);
  ready(app, OPEN_LIBRARY);
  const state = picturesOf(app);
  if (!state.offered.has(id)) throw unknownCover();
  const kept = state.covers.get(id);
  if (kept) {
    state.covers.delete(id);
    state.covers.set(id, kept);
    return kept;
  }
  const turn = turnOf(app);
  let loading = state.loading.get(id);
  if (!loading) {
    loading = oneAtATime(state, async () => {
      // It may have waited for a slot while the reader turned search off.
      ready(app, OPEN_LIBRARY);
      // Without default=false an unknown cover is a placeholder picture instead of a clear 404.
      const address = new URL(`/b/id/${id}-M.jpg?default=false`, app.network.covers!);
      const bytes = await get(app, OPEN_LIBRARY, address, COVER_BYTES, "image/*", undefined, noCover);
      try {
        return cleanImage(bytes, MAX_COVER_SIDE);
      } catch {
        throw unreadable();
      }
    }).finally(() => state.loading.delete(id));
    state.loading.set(id, loading);
  }
  const picture = await loading;
  // The reader may have turned search off while the picture was on its way.
  stillOn(app, OPEN_LIBRARY, turn);
  if (!state.covers.has(id)) {
    state.covers.set(id, picture);
    state.cachedBytes += picture.bytes.length;
    while (state.covers.size > CACHE_ENTRIES || state.cachedBytes > CACHE_BYTES) {
      const [oldest, dropped] = state.covers.entries().next().value!;
      state.covers.delete(oldest);
      state.cachedBytes -= dropped.bytes.length;
    }
  }
  return picture;
}
