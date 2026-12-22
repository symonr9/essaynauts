import "server-only";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { book } from "@/server/db/schema";
import { fold } from "@/server/db/query";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { cleanIsbn, isIsbn } from "@/features/library/shared/library";
import { cleanImage, type CleanImage } from "@/features/essays/server/images";
import { getSettings } from "@/features/settings/server/settings";
import packageJson from "../../../../package.json";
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

const FIELDS = [
  "key,title,author_name,first_publish_year,cover_i,number_of_pages_median,edition_count",
  "series_name,series_position",
  // The one edition that fits the search best.
  "editions,editions.key,editions.isbn,editions.publisher,editions.publish_date,editions.language",
].join(",");
const SEARCH_BYTES = 1024 * 1024;
const COVER_BYTES = 5 * 1024 * 1024;
/** Covers are small. A larger picture is refused before the page has to draw it. */
export const MAX_COVER_SIDE = 3000;
/** One limit for a whole request, redirects included. */
const DEADLINE_MS = 12_000;
const MAX_HOPS = 3;
const COVERS_AT_ONCE = 6;
const CACHE_ENTRIES = 200;
const CACHE_BYTES = 32 * 1024 * 1024;
/** Covers and works the page may ask for: those of results it was recently shown. */
const OFFERED = 1000;
const DETAILS_KEPT = 50;
const EDITION_KEY = /^\/books\/OL[1-9]\d{0,11}M$/;

const off = () =>
  new AppError("lookup_off", 409, "Book search is off. Turn it on in Settings, or add the book by hand.");
const offline = () =>
  new AppError("lookup_offline", 503, "Book search needs a connection. You can still add the book by hand.");
const busy = () =>
  new AppError("lookup_busy", 503, "Open Library is busy. Try again in a minute, or add the book by hand.");
const unreadable = () =>
  new AppError(
    "lookup_unreadable",
    502,
    "Open Library sent something Essaynauts could not read. Try again later, or add the book by hand.",
  );
const superseded = () => new AppError("lookup_replaced", 409, "A newer search replaced this one.");
const noCover = () => new AppError("not_found", 404, "Open Library has no cover for this book.");
const unknownWork = () => new AppError("not_found", 404, "That book is not in your latest search.");
const unknownCover = () => new AppError("not_found", 404, "That cover is not in your latest search.");

/** What a search already said about a work, kept until the reader picks it. */
interface Offered {
  editionKey: string | null;
  edition: FoundEdition;
  series: string | null;
  seriesPlace: number | null;
}

/** Per running library. One process serves one profile, so nothing here is shared between libraries. */
interface State {
  busy: boolean;
  next: number;
  waiting: { resolve: () => void; reject: (reason: AppError) => void } | null;
  covers: Map<number, CleanImage>;
  cachedBytes: number;
  loading: Map<number, Promise<CleanImage>>;
  running: number;
  queue: (() => void)[];
  offered: Set<number>;
  works: Map<string, Offered>;
  details: Map<string, FoundDetails>;
  /** Rises each time search is turned off, so a reply that was on its way is not kept once it is on again. */
  turn: number;
}
const states = new WeakMap<App, State>();
function stateOf(app: App): State {
  let state = states.get(app);
  if (!state) {
    state = {
      busy: false,
      next: 0,
      waiting: null,
      covers: new Map(),
      cachedBytes: 0,
      loading: new Map(),
      running: 0,
      queue: [],
      offered: new Set(),
      works: new Map(),
      details: new Map(),
      turn: 0,
    };
    states.set(app, state);
  }
  return state;
}

/** Forget covers and details when the reader turns search off, so nothing fetched earlier is still served. */
export function forgetLookups(app: App): void {
  const state = stateOf(app);
  state.turn++;
  state.covers.clear();
  state.cachedBytes = 0;
  state.offered.clear();
  state.works.clear();
  state.details.clear();
}

/** Records come only from Open Library. Its cover service passes pictures on to the archive. */
function allowed(app: App, url: URL, isPicture: boolean): boolean {
  const { search } = app.network;
  if (search?.startsWith("http://127.0.0.1:")) return url.origin === search;
  const host = url.hostname.toLowerCase();
  return (
    url.protocol === "https:" &&
    url.port === "" &&
    !url.username &&
    !url.password &&
    (host === "openlibrary.org" ||
      (isPicture &&
        (host === "covers.openlibrary.org" ||
          host === "archive.org" ||
          /^[a-z0-9-]+(\.[a-z0-9-]+)*\.archive\.org$/.test(host))))
  );
}

function agent(app: App, url: URL): string {
  const name = `Essaynauts/${packageJson.version}`;
  const contact = getSettings(app).lookupContact;
  // The address goes only to Open Library itself, not to the archive that stores the pictures.
  const theirs = url.hostname === "openlibrary.org" || url.hostname.endsWith(".openlibrary.org");
  return contact && (theirs || url.origin === app.network.search) ? `${name} (${contact})` : name;
}

/** Read at most limit bytes of the decoded body. A larger reply is refused, whatever it claims to be. */
async function readBody(reply: Response, limit: number): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = reply.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      // Not awaited: the rest of the body is unwanted, and stopping it need not hold up the reply.
      void reader.cancel().catch(() => {});
      throw unreadable();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

const deadline = (app: App) => AbortSignal.timeout(app.network.deadline ?? DEADLINE_MS);

async function get(
  app: App,
  start: URL,
  limit: number,
  accept: string,
  signal = deadline(app),
): Promise<Buffer> {
  let url = start;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    if (!allowed(app, url, accept === "image/*")) throw unreadable();
    if (signal.aborted) throw busy();
    let reply: Response;
    try {
      reply = await app.network.fetch(url.href, {
        redirect: "manual",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        headers: { "user-agent": agent(app, url), accept },
        signal,
      });
    } catch (error) {
      throw signal.aborted || (error as Error).name === "TimeoutError" ? busy() : offline();
    }
    try {
      if ([301, 302, 303, 307, 308].includes(reply.status)) {
        const location = reply.headers.get("location");
        void reply.body?.cancel().catch(() => {});
        if (!location) throw unreadable();
        try {
          url = new URL(location, url);
        } catch {
          throw unreadable();
        }
        continue;
      }
      if (reply.status === 429 || reply.status >= 500) throw busy();
      if (reply.status === 404 && accept === "image/*") throw noCover();
      if (!reply.ok) throw unreadable();
      return await readBody(reply, limit);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw signal.aborted ? busy() : offline();
    }
  }
  throw unreadable();
}

/** Wait until Open Library may be asked again. */
async function spaced(app: App): Promise<void> {
  const wait = stateOf(app).next - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}

/**
 * Wait for this search's turn. One runs at a time, starts at least the network's spacing after the last, and a
 * newer search replaces one that is still waiting.
 */
async function searchTurn(app: App): Promise<() => void> {
  const state = stateOf(app);
  if (state.busy) {
    state.waiting?.reject(superseded());
    await new Promise<void>((resolve, reject) => (state.waiting = { resolve, reject }));
  }
  state.busy = true;
  await spaced(app);
  return () => {
    state.next = Date.now() + app.network.spacing;
    const next = state.waiting;
    state.waiting = null;
    if (next) next.resolve();
    else state.busy = false;
  };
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

/** Books already in the library that the results name, by their Open Library work or their title and author. */
function matchLibrary(app: App, results: Omit<Found, "inLibrary">[]): Found[] {
  if (!results.length) return [];
  const keys = results.map((result) => result.key);
  const titles = [...new Set(results.map((result) => fold(result.title)))];
  const rows = app.db
    .select({
      id: book.id,
      title: book.title,
      author: book.author,
      key: book.lookupKey,
      hidden: book.hiddenAt,
    })
    .from(book)
    .where(
      and(
        eq(book.ownerId, app.ownerId),
        or(inArray(book.lookupKey, keys), inArray(sql`fold(${book.title})`, titles)),
      ),
    )
    .limit(500)
    .all();
  return results.map((result) => {
    const first = result.authors[0] ? fold(result.authors[0]) : "";
    const row =
      rows.find((candidate) => candidate.key === result.key) ??
      rows.find(
        (candidate) =>
          fold(candidate.title) === fold(result.title) && (!first || fold(candidate.author).includes(first)),
      );
    return { ...result, inLibrary: row ? { id: row.id, hidden: row.hidden !== null } : null };
  });
}

function ready(app: App): void {
  if (!getSettings(app).bookSearch || !app.network.search || !app.network.covers) throw off();
}

/** Keep the newest entries of a map or set. The oldest go first. */
function trim(kept: Map<unknown, unknown> | Set<unknown>, most: number) {
  while (kept.size > most) kept.delete(kept.keys().next().value);
}

export async function searchBooks(app: App, text: string, page = 1): Promise<FoundPage> {
  ready(app);
  const url = new URL("/search.json", app.network.search!);
  const isbn = cleanIsbn(text);
  if (isIsbn(isbn)) url.searchParams.set("isbn", isbn);
  else url.searchParams.set("q", text);
  url.searchParams.set("fields", FIELDS);
  url.searchParams.set("limit", String(PAGE_RESULTS));
  if (page > 1) url.searchParams.set("offset", String((page - 1) * PAGE_RESULTS));
  const { turn } = stateOf(app);
  const done = await searchTurn(app);
  let body: Buffer;
  try {
    // The reader may have turned search off while this one waited its turn.
    ready(app);
    body = await get(app, url, SEARCH_BYTES, "application/json");
  } finally {
    done();
  }
  let parsed: z.infer<typeof reply>;
  try {
    parsed = reply.parse(JSON.parse(body.toString("utf8")));
  } catch {
    throw unreadable();
  }
  const docs = parsed.docs.slice(0, PAGE_RESULTS);
  const read = docs.map(readResult).filter((result) => result !== null);
  const results = read.map(({ found }) => found);
  const { offered, works } = stateOf(app);
  // A search that was already on its way when the reader turned search off offers nothing.
  if (!getSettings(app).bookSearch || turn !== stateOf(app).turn) throw off();
  for (const result of results) {
    if (result.coverId === null) continue;
    offered.delete(result.coverId);
    offered.add(result.coverId);
  }
  trim(offered, OFFERED);
  for (const { found, offered: more } of read) {
    works.delete(found.key);
    works.set(found.key, more);
  }
  trim(works, OFFERED);
  const total = whole(parsed.numFound, 0, 1e9) ?? results.length;
  const more = docs.length === PAGE_RESULTS && page < MAX_PAGES && page * PAGE_RESULTS < total;
  return { total, results: matchLibrary(app, results), next: more ? page + 1 : null };
}

type Json = Record<string, unknown>;

/** Read one record by its key. A work that was merged into another names the one that replaced it. */
async function record(app: App, start: string, pattern: RegExp, signal: AbortSignal): Promise<Json> {
  let key = start;
  for (let hop = 0; hop < 3; hop++) {
    await spaced(app);
    // The reader may have turned search off since the last request.
    ready(app);
    let item: Json;
    try {
      const body = await get(
        app,
        new URL(`${key}.json`, app.network.search!),
        SEARCH_BYTES,
        "application/json",
        signal,
      );
      item = z.record(z.string(), z.unknown()).parse(JSON.parse(body.toString("utf8")));
    } catch (error) {
      throw error instanceof AppError ? error : unreadable();
    } finally {
      stateOf(app).next = Date.now() + app.network.spacing;
    }
    if ((item.type as { key?: unknown } | undefined)?.key !== "/type/redirect") return item;
    if (typeof item.location !== "string" || !pattern.test(item.location)) throw unreadable();
    key = item.location;
  }
  throw unreadable();
}

/** Everything useful Open Library says about one result, for the form that adds the book. */
export async function lookupDetails(app: App, key: string): Promise<FoundDetails> {
  if (!getSettings(app).bookSearch) forgetLookups(app);
  ready(app);
  const state = stateOf(app);
  const known = state.works.get(key);
  if (!known) throw unknownWork();
  const kept = state.details.get(key);
  if (kept) return kept;
  const { turn } = state;
  const done = await searchTurn(app);
  // The same details may have arrived while this one waited its turn.
  const arrived = state.details.get(key);
  if (arrived) {
    done();
    return arrived;
  }
  // One limit for both halves, so a slow service never holds up the next search for long.
  const signal = deadline(app);
  let work: Json | null = null;
  let edition: Json | null = null;
  let failure: unknown = null;
  try {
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
  } finally {
    done();
  }
  // Nothing is shown once search is off, even if it had already arrived.
  if (!getSettings(app).bookSearch || turn !== state.turn) throw off();
  if (!work && !edition) throw failure;
  const own = readEdition(edition, isIsbn);
  const { tags, genre } = readSubjects(work?.subjects);
  const details: FoundDetails = {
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
  if (!details.partial) {
    state.details.set(key, details);
    trim(state.details, DETAILS_KEPT);
  }
  return details;
}

/** Run at most COVERS_AT_ONCE at a time. A finished slot passes straight to the next waiter, so none is lost. */
async function oneAtATime<T>(state: State, work: () => Promise<T>): Promise<T> {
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
  ready(app);
  const state = stateOf(app);
  if (!state.offered.has(id)) throw unknownCover();
  const kept = state.covers.get(id);
  if (kept) {
    state.covers.delete(id);
    state.covers.set(id, kept);
    return kept;
  }
  const { turn } = state;
  let loading = state.loading.get(id);
  if (!loading) {
    loading = oneAtATime(state, async () => {
      // It may have waited for a slot while the reader turned search off.
      ready(app);
      // Without default=false an unknown cover is a placeholder picture instead of a clear 404.
      const address = new URL(`/b/id/${id}-M.jpg?default=false`, app.network.covers!);
      const bytes = await get(app, address, COVER_BYTES, "image/*");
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
  if (!getSettings(app).bookSearch || turn !== state.turn) throw off();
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
