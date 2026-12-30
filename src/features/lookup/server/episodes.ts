import "server-only";
import { findBook } from "@/features/library/server/books";
import { formOf, readFacts } from "@/features/library/shared/media";
import { getSettings } from "@/features/settings/server/settings";
import { fold } from "@/server/db/query";
import type { book } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { type EpisodePage, PODCAST_KEY } from "../shared/lookup";
import { openStart } from "./article";
import { decode, readHtml } from "./describe";
import { decodeFeed, type FeedEpisode, readEpisodes } from "./feed";
import { askPodcasts, FEED_TYPES, type KnownShow, plain, PODCASTS } from "./podcasts";
import { deadline, stateOf, trim, turnOf } from "./service";

type Work = typeof book.$inferSelect;

const PAGE_SIZE = 25;
/** Many hundred episodes. A longer feed is read this far. */
const FEED_BYTES = 8 * 1024 * 1024;
/** Paging and searching use what was read. A new episode shows after this long. */
const KEPT_MS = 10 * 60_000;
const LATE_MS = 60_000;
/** The longest search goes on without a break. */
const STRETCH_MS = 20;
const SHOWS_KEPT = 3;

const BY_HAND = "You can type the episode instead.";
const off = () => new AppError("lookup_off", 409, `Online search is off. Turn it on in Settings. ${BY_HAND}`);
const unknown = () => new AppError("not_found", 404, `Couldn’t find this podcast online. ${BY_HAND}`);
const failed = () =>
  new AppError("lookup_offline", 503, `Couldn’t load the episodes. Try again in a minute. ${BY_HAND}`);

const empty = () =>
  new AppError("no_episodes", 404, `This show’s feed has no episodes to pick from. ${BY_HAND}`);

interface Read {
  episodes: FeedEpisode[];
  guess: EpisodePage["guess"];
  isCut: boolean;
  isLate: boolean;
  /** The last search and what it found. */
  search: string;
  found: FeedEpisode[];
}
interface Kept {
  /** What the show was found by. Another title or key asks again. */
  by: string;
  /** Tells it from a later reading of the same show. */
  turn: symbol;
  read: Promise<Read>;
}

const isOn = (app: App) => getSettings(app).bookSearch && !!app.network.podcasts && !!app.network.page;

/** The number of a show, from its key or from the link to its page at Apple. */
const numberOf = ({ lookupKey, url }: Work): string | undefined =>
  PODCAST_KEY.exec(lookupKey ?? "")?.[1] ??
  /^https?:\/\/(?:podcasts|itunes)\.apple\.com\/[^?#]*\/id([1-9]\d{0,10})(?:[/?#]|$)/i.exec(url ?? "")?.[1];

interface Show {
  feed: string;
  guess: EpisodePage["guess"];
}

/**
 * Where the feed of a show is. A show without a number is found by its whole title. Its host decides when several share
 * the title, and the reader sees which show was meant.
 */
async function showOf(app: App, work: Work): Promise<Show> {
  const number = numberOf(work);
  if (number) {
    const key = `podcastindex:${number}`;
    const offered = stateOf(app, PODCASTS).works.get(key) as KnownShow | undefined;
    if (offered) return { feed: offered.feed, guess: null };
    const show = (await askPodcasts(app, "lookup", { id: number }, true)).find(
      ({ found }) => found.key === key,
    );
    if (show) return { feed: show.known.feed, guess: null };
  }
  const title = plain(work.title);
  if (!title) throw unknown();
  // A common title can hide the right show, and its host brings it up.
  for (const term of work.author ? [work.title, `${work.title} ${work.author}`] : [work.title]) {
    const same = (await askPodcasts(app, "search", { term: term.slice(0, 200) }, true)).filter(
      ({ found }) => plain(found.title) === title,
    );
    const host = plain(work.author);
    const byHost = same.filter(({ found }) => host && found.authors.some((name) => plain(name) === host));
    const [only, another] = byHost.length ? byHost : same;
    // The episodes of another show with this title would only mislead.
    if (only && !another) {
      const guess = { title: only.found.title, host: only.found.authors[0] ?? null };
      return { feed: only.known.feed, guess };
    }
  }
  throw unknown();
}

async function readShow(app: App, work: Work): Promise<Read> {
  const { feed, guess } = await showOf(app, work);
  const file = await openStart(app, feed, FEED_TYPES, FEED_BYTES, deadline(app));
  const { episodes, isCut } = await readEpisodes(decodeFeed(file.bytes, file.type));
  if (!episodes.length) throw file.isLate ? failed() : empty();
  return { episodes, guess, isCut: isCut || file.isCut, isLate: file.isLate, search: "", found: episodes };
}

/** Holds no list itself, so one that made way for another leaves the memory at once. */
function forgetIn(wait: number, kept: Map<string, Kept>, id: string, turn: symbol): void {
  const forget = () => void (kept.get(id)?.turn === turn && kept.delete(id));
  if (wait) setTimeout(forget, wait).unref();
  else forget();
}

/** Read a show once, also when several requests ask for it together. */
async function episodesOf(app: App, work: Work): Promise<Read> {
  if (!isOn(app)) throw off();
  const kept = stateOf(app, PODCASTS).lists as Map<string, Kept>;
  const turn = turnOf(app);
  const by = [work.title, work.author, work.lookupKey, work.url].join("\n");
  let show = kept.get(work.id);
  if (!show || show.by !== by) {
    const mine: Kept = { by, turn: Symbol(), read: readShow(app, work) };
    show = mine;
    kept.delete(work.id);
    kept.set(work.id, mine);
    trim(kept, SHOWS_KEPT);
    const { turn: mineOnly } = mine;
    mine.read.then(
      // One that ran out of time may do better soon.
      ({ isLate }) => forgetIn(isLate ? LATE_MS : KEPT_MS, kept, work.id, mineOnly),
      () => forgetIn(0, kept, work.id, mineOnly),
    );
  }
  try {
    const read = await show.read;
    // Nothing is shown once search is off.
    if (!isOn(app) || turn !== turnOf(app)) throw off();
    return read;
  } catch (error) {
    if (!isOn(app)) throw off();
    throw error instanceof AppError && ["not_found", "no_episodes"].includes(error.code) ? error : failed();
  }
}

/** The words of show notes, without their tags. A cut can be inside a tag. A "<3" is not one. */
const wordsOf = (notes: string) => fold(decode(notes.replace(/<[a-z/!][^<>]*(>|$)/gi, " ")));

/**
 * The words a reader searched for, in the title or else in the show notes. Other requests are answered between two
 * stretches, and the last search is kept for its next page.
 */
async function matching(read: Read, search: string): Promise<FeedEpisode[]> {
  const asked = plain(search);
  if (!asked) return read.episodes;
  if (read.search === asked) return read.found;
  const words = asked.split(" ");
  const has = (text: string) => words.every((word) => text.includes(word));
  const [titled, noted]: FeedEpisode[][] = [[], []];
  let next = performance.now() + STRETCH_MS;
  for (const one of read.episodes) {
    const title = plain(one.title);
    if (has(title)) titled!.push(one);
    else if (has(`${title} ${wordsOf(one.notes)}`)) noted!.push(one);
    if (performance.now() < next) continue;
    await new Promise((resolve) => setImmediate(resolve));
    next = performance.now() + STRETCH_MS;
  }
  read.search = asked;
  return (read.found = [...titled!, ...noted!]);
}

/** Episodes of a podcast in the library, a page at a time. Asked for only when the reader opens the list. */
export async function listEpisodes(
  app: App,
  id: string,
  search: string,
  after: number,
): Promise<EpisodePage> {
  const work = findBook(app, app.db, id);
  if (formOf(work.medium, readFacts(work.medium, work.facts)) !== "podcast")
    throw new AppError("invalid_input", 400, "Only a podcast has episodes to choose from.");
  const read = await episodesOf(app, work);
  const turn = turnOf(app);
  const found = await matching(read, search);
  // Search can be turned off during a long one.
  if (!isOn(app) || turn !== turnOf(app)) throw off();
  const end = after + PAGE_SIZE;
  return {
    guess: read.guess,
    total: found.length,
    episodes: found.slice(after, end).map(({ title, date, minutes, notes }) => ({
      ...{ title, date, minutes },
      // The notes were cut at a length, which can be inside a tag.
      notes: readHtml(notes.replace(/<[a-z/!][^<>]*$/i, ""), true),
    })),
    next: end < found.length ? end : null,
    isCut: read.isCut,
  };
}
