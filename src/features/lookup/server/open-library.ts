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
import { type Found, type FoundPage, MAX_RESULTS, WORK_KEY } from "../shared/lookup";

const FIELDS = "key,title,author_name,first_publish_year,cover_i,number_of_pages_median,edition_count";
const SEARCH_BYTES = 1024 * 1024;
const COVER_BYTES = 5 * 1024 * 1024;
/** Covers are small. A larger picture is refused before the page has to draw it. */
export const MAX_COVER_SIDE = 3000;
/** One limit for a whole request, redirects included. */
const DEADLINE_MS = 12_000;
const MAX_HOPS = 3;
const COVERS_AT_ONCE = 4;
const CACHE_ENTRIES = 200;
const CACHE_BYTES = 32 * 1024 * 1024;
/** Covers the page may ask for: those of results it was recently shown. */
const OFFERED = 1000;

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
const unknownCover = () => new AppError("not_found", 404, "That cover is not in your latest search.");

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
    };
    states.set(app, state);
  }
  return state;
}

/** Forget covers when the reader turns search off, so nothing fetched earlier is still served. */
export function forgetLookups(app: App): void {
  const state = stateOf(app);
  state.covers.clear();
  state.cachedBytes = 0;
  state.offered.clear();
}

function allowed(app: App, url: URL): boolean {
  const { search } = app.network;
  if (search?.startsWith("http://127.0.0.1:")) return url.origin === search;
  const host = url.hostname.toLowerCase();
  return (
    url.protocol === "https:" &&
    url.port === "" &&
    !url.username &&
    !url.password &&
    (host === "openlibrary.org" ||
      host === "covers.openlibrary.org" ||
      host === "archive.org" ||
      /^[a-z0-9-]+(\.[a-z0-9-]+)*\.archive\.org$/.test(host))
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

async function get(app: App, start: URL, limit: number, accept: string): Promise<Buffer> {
  const signal = AbortSignal.timeout(app.network.deadline ?? DEADLINE_MS);
  let url = start;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    if (!allowed(app, url)) throw unreadable();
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
  const wait = state.next - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  return () => {
    state.next = Date.now() + app.network.spacing;
    const next = state.waiting;
    state.waiting = null;
    if (next) next.resolve();
    else state.busy = false;
  };
}

/** Letters only, with the characters that could reorder or hide text removed. */
const clean = (value: unknown, max: number): string =>
  typeof value === "string"
    ? value
        .normalize("NFC")
        .replace(/[\p{Cc}\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u{e0000}-\u{e007f}]/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max)
        .trim()
    : "";
const whole = (value: unknown, min: number, max: number): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null;

const reply = z.object({ numFound: z.number().optional(), docs: z.array(z.unknown()).max(1000) });

function readResult(doc: unknown): Omit<Found, "inLibrary"> | null {
  if (typeof doc !== "object" || doc === null) return null;
  const item = doc as Record<string, unknown>;
  const key = typeof item.key === "string" && WORK_KEY.test(item.key) ? item.key : null;
  const title = clean(item.title, 500);
  if (!key || !title) return null;
  const authors = (Array.isArray(item.author_name) ? item.author_name : [])
    .map((name) => clean(name, 100))
    .filter(Boolean)
    .slice(0, 5);
  return {
    key,
    title,
    authors,
    year: whole(item.first_publish_year, 0, 9999),
    pages: whole(item.number_of_pages_median, 1, 100_000),
    coverId: whole(item.cover_i, 1, 9_999_999_999),
    editions: whole(item.edition_count, 0, 1_000_000),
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

export async function searchBooks(app: App, text: string): Promise<FoundPage> {
  ready(app);
  const url = new URL("/search.json", app.network.search!);
  const isbn = cleanIsbn(text);
  if (isIsbn(isbn)) url.searchParams.set("isbn", isbn);
  else url.searchParams.set("q", text);
  url.searchParams.set("fields", FIELDS);
  url.searchParams.set("limit", String(MAX_RESULTS));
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
  const results = parsed.docs
    .map(readResult)
    .filter((result) => result !== null)
    .slice(0, MAX_RESULTS);
  const { offered } = stateOf(app);
  // A search that was already on its way when the reader turned search off offers nothing.
  if (!getSettings(app).bookSearch) throw off();
  for (const result of results) {
    if (result.coverId === null) continue;
    offered.delete(result.coverId);
    offered.add(result.coverId);
  }
  while (offered.size > OFFERED) offered.delete(offered.values().next().value!);
  return { total: whole(parsed.numFound, 0, 1e9) ?? results.length, results: matchLibrary(app, results) };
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
  if (!getSettings(app).bookSearch) {
    forgetLookups(app);
    throw off();
  }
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
