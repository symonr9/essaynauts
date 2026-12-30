import "server-only";
import { z } from "zod";
import packageJson from "../../../../package.json";
import { getSettings } from "@/features/settings/server/settings";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { type Network, readBody } from "@/server/platform/network";
import type { FoundDetails } from "../shared/lookup";

export const REPLY_BYTES = 1024 * 1024;
/** One limit for a whole request, redirects included. */
const DEADLINE_MS = 12_000;
const MAX_HOPS = 3;
/** Covers and works the page may ask for: those of results it was recently shown. */
export const OFFERED = 1000;
const DETAILS_KEPT = 50;

/** One outside site that knows about works. Everything a site may differ in is here. */
export interface Service {
  id: "openlibrary" | "tvmaze" | "wikidata" | "podcastindex";
  /** As the reader knows it. */
  name: string;
  /** What it looks up, inside a sentence. */
  noun: string;
  /** The addresses it needs. Without them this lookup is off. */
  origins: (network: Network) => (string | null)[];
  /** Where a request, or a redirect it leads to, may go. */
  allows: (url: URL, isPicture: boolean) => boolean;
  /** Hosts that asked for a way to reach the reader. The address in Settings goes nowhere else. */
  contact: (url: URL) => boolean;
  /** The shortest time between two requests, in milliseconds. */
  spacing: number;
}

/** What the reader is told. A function, because sites are set up while this file is still loading. */
export function problems({ name, noun }: Service) {
  return {
    off: () =>
      new AppError(
        "lookup_off",
        409,
        `Online search is off. Turn it on in Settings, or add the ${noun} by hand.`,
      ),
    offline: () =>
      new AppError(
        "lookup_offline",
        503,
        `${noun === "book" ? "Online search" : name} needs a connection. You can still add the ${noun} by hand.`,
      ),
    busy: () =>
      new AppError("lookup_busy", 503, `${name} is busy. Try again in a minute, or add the ${noun} by hand.`),
    unreadable: () =>
      new AppError(
        "lookup_unreadable",
        502,
        `${name} isn’t working right now. Try again later, or add the ${noun} by hand.`,
      ),
    unknown: () =>
      new AppError("not_found", 404, `That result has expired. Search again to add the ${noun}.`),
  };
}
const superseded = () => new AppError("lookup_replaced", 409, "You started a new search.");

/** What one running library remembers about one site. */
interface State {
  busy: boolean;
  next: number;
  waiting: { resolve: () => void; reject: (reason: AppError) => void } | null;
  /** What no search may replace, such as finding a show again for its episodes. It goes before a waiting search. */
  patient: (() => void)[];
  /** What a search said about each result, kept until the reader picks it. Nothing else may be asked about. */
  works: Map<string, unknown>;
  details: Map<string, FoundDetails>;
  /** Lists of episodes, which can be long. */
  lists: Map<string, unknown>;
}
interface Lookups {
  states: Map<Service["id"], State>;
  /** Rises each time search is turned off, so a reply that was on its way is not kept once it is on again. */
  turn: number;
}
/** Per running library. One process serves one profile, so nothing here is shared between libraries. */
const lookups = new WeakMap<App, Lookups>();
function lookupsOf(app: App): Lookups {
  let found = lookups.get(app);
  if (!found) lookups.set(app, (found = { states: new Map(), turn: 0 }));
  return found;
}
/** Each site has its own queue, so a slow one never holds up another. */
export function stateOf(app: App, { id }: Service): State {
  const { states } = lookupsOf(app);
  let state = states.get(id);
  if (!state) {
    state = {
      busy: false,
      next: 0,
      waiting: null,
      patient: [],
      works: new Map(),
      details: new Map(),
      lists: new Map(),
    };
    states.set(id, state);
  }
  return state;
}
export const turnOf = (app: App): number => lookupsOf(app).turn;

/** Forget results and details when the reader turns search off, so nothing fetched earlier is still served. */
export function forgetResults(app: App): void {
  const found = lookupsOf(app);
  found.turn++;
  for (const { works, details, lists } of found.states.values()) {
    works.clear();
    details.clear();
    lists.clear();
  }
}

/** Whether search is on. A site without an address, as in a test profile, is off too. */
export function ready(app: App, service: Service): void {
  if (!getSettings(app).bookSearch || service.origins(app.network).includes(null)) {
    throw problems(service).off();
  }
}
/** Refuse to show what arrived after search was turned off. */
export function stillOn(app: App, service: Service, turn: number): void {
  if (!getSettings(app).bookSearch || turn !== turnOf(app)) throw problems(service).off();
}

function allowed(app: App, service: Service, url: URL, isPicture: boolean): boolean {
  const [site] = service.origins(app.network);
  if (site?.startsWith("http://127.0.0.1:")) return url.origin === site;
  return (
    url.protocol === "https:" &&
    url.port === "" &&
    !url.username &&
    !url.password &&
    service.allows(url, isPicture)
  );
}

function agent(app: App, service: Service, url: URL): string {
  const name = `Essaynauts/${packageJson.version}`;
  const contact = getSettings(app).lookupContact;
  return contact && service.contact(url) ? `${name} (${contact})` : name;
}

export const deadline = (app: App) => AbortSignal.timeout(app.network.deadline ?? DEADLINE_MS);

/** Fetch from one site. `missing` answers a 404 when that is an ordinary reply. */
export async function get(
  app: App,
  service: Service,
  start: URL,
  limit: number,
  accept: string,
  signal = deadline(app),
  missing?: () => AppError,
): Promise<Buffer> {
  const { unreadable, busy, offline } = problems(service);
  let url = start;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    if (!allowed(app, service, url, accept === "image/*")) throw unreadable();
    if (signal.aborted) throw busy();
    let reply: Response;
    try {
      reply = await app.network.fetch(url.href, {
        redirect: "manual",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        headers: { "user-agent": agent(app, service, url), accept },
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
      if (reply.status === 404 && missing) throw missing();
      if (!reply.ok) throw unreadable();
      return await readBody(reply, limit, unreadable);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw signal.aborted ? busy() : offline();
    }
  }
  throw unreadable();
}

/** Wait until the site may be asked again. */
export async function spaced(app: App, service: Service): Promise<void> {
  const wait = stateOf(app, service).next - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}

/** Start the wait before the next request. */
export function rest(app: App, service: Service): void {
  stateOf(app, service).next = Date.now() + Math.min(app.network.spacing, service.spacing);
}

/**
 * Wait for this search's turn. One runs at a time, starts at least the site's spacing after the last, and a
 * newer search replaces one that is still waiting, unless that one is patient.
 */
export async function searchTurn(app: App, service: Service, isPatient = false): Promise<() => void> {
  const state = stateOf(app, service);
  if (state.busy && isPatient) await new Promise<void>((resolve) => state.patient.push(resolve));
  else if (state.busy) {
    state.waiting?.reject(superseded());
    await new Promise<void>((resolve, reject) => (state.waiting = { resolve, reject }));
  }
  state.busy = true;
  await spaced(app, service);
  return () => {
    rest(app, service);
    const first = state.patient.shift();
    if (first) return first();
    const next = state.waiting;
    state.waiting = null;
    if (next) next.resolve();
    else state.busy = false;
  };
}

/** Keep the newest entries of a map or set. The oldest go first. */
export function trim(kept: Map<unknown, unknown> | Set<unknown>, most: number) {
  while (kept.size > most) kept.delete(kept.keys().next().value);
}

/** Run one search in its turn and return the parsed reply. */
export async function searchOf(app: App, service: Service, url: URL, isPatient = false): Promise<unknown> {
  ready(app, service);
  const turn = turnOf(app);
  const done = await searchTurn(app, service, isPatient);
  let body: Buffer;
  try {
    // The reader may have turned search off while this one waited its turn.
    ready(app, service);
    body = await get(app, service, url, REPLY_BYTES, "application/json");
  } finally {
    done();
  }
  // A search that was already on its way when the reader turned search off offers nothing.
  stillOn(app, service, turn);
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    throw problems(service).unreadable();
  }
}

/** Let the page ask for the details of these results. */
export function offerWorks(app: App, service: Service, results: Map<string, unknown>): void {
  const { works } = stateOf(app, service);
  for (const [key, known] of results) {
    works.delete(key);
    works.set(key, known);
  }
  trim(works, OFFERED);
}

/** Read one JSON reply that names things by key, and wait before the next. */
export async function getRecord(
  app: App,
  service: Service,
  url: URL,
  signal: AbortSignal,
  limit = REPLY_BYTES,
): Promise<Record<string, unknown>> {
  await spaced(app, service);
  // The reader may have turned search off since the last request.
  ready(app, service);
  try {
    const body = await get(app, service, url, limit, "application/json", signal);
    return z.record(z.string(), z.unknown()).parse(JSON.parse(body.toString("utf8")));
  } catch (error) {
    throw error instanceof AppError ? error : problems(service).unreadable();
  } finally {
    rest(app, service);
  }
}

/**
 * Details of a result the reader picked, read once and kept. `read` gets what the search said about it. Its requests
 * share one limit, so a slow site never holds up the next search for long.
 */
export async function detailsOf<Known>(
  app: App,
  service: Service,
  key: string,
  read: (known: Known, signal: AbortSignal) => Promise<FoundDetails>,
  /** Another site has the details, so the next search here need not wait for them. */
  isElsewhere = false,
): Promise<FoundDetails> {
  if (!getSettings(app).bookSearch) forgetResults(app);
  ready(app, service);
  const { works, details } = stateOf(app, service);
  if (!works.has(key)) throw problems(service).unknown();
  const known = works.get(key) as Known;
  const kept = details.get(key);
  if (kept) return kept;
  const turn = turnOf(app);
  const done = isElsewhere ? () => {} : await searchTurn(app, service);
  let found: FoundDetails;
  try {
    // The same details may have arrived while this one waited its turn.
    found = details.get(key) ?? (await read(known, deadline(app)));
  } catch (error) {
    // Nothing is shown once search is off, not even what went wrong.
    stillOn(app, service, turn);
    throw error;
  } finally {
    done();
  }
  stillOn(app, service, turn);
  if (!found.partial) {
    details.set(key, found);
    trim(details, DETAILS_KEPT);
  }
  return found;
}
