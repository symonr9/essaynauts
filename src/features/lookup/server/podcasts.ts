import "server-only";
import { fold } from "@/server/db/query";
import type { App } from "@/server/platform/app";
import type { Found, FoundDetails, FoundPage } from "../shared/lookup";
import { offerPicture, openStart } from "./article";
import { clean, decode, NO_FOUND_EDITION, whole } from "./describe";
import { decodeFeed, hostName, readFeed } from "./feed";
import { matchLibrary } from "./match";
import { detailsOf, offerWorks, problems, type Service, searchOf } from "./service";

const PODCASTS: Service = {
  id: "podcastindex",
  name: "Podcast Index",
  noun: "podcast",
  origins: ({ podcasts }) => [podcasts],
  allows: ({ hostname }) => hostname === "api.podcastindex.org",
  contact: () => false,
  // It does not say how often it may be asked.
  spacing: 1000,
};
const { unreadable } = problems(PODCASTS);

/** A show describes itself before its episodes, so the rest of a long feed is not needed. */
const FEED_BYTES = 1024 * 1024;
const MOST_RESULTS = 24;
const FEED_TYPES = "application/rss+xml,application/xml;q=0.9,text/xml;q=0.8,*/*;q=0.1";

/** What the search said about a show, until the reader picks it. */
interface Known {
  feed: string;
  picture: string | null;
  genres: string[];
}
type Json = Record<string, unknown>;
const object = (value: unknown): Json => (typeof value === "object" && value !== null ? (value as Json) : {});
const webAddress = (value: unknown): string | null => {
  if (typeof value !== "string" || value.length > 2000 || !URL.canParse(value)) return null;
  return ["http:", "https:"].includes(new URL(value).protocol) ? value : null;
};

function readShow(value: unknown): { found: Omit<Found, "inLibrary">; known: Known } | null {
  const show = object(value);
  const id = whole(show.collectionId, 1, 99_999_999_999);
  const title = clean(decode(clean(show.collectionName, 1000)), 500);
  const feed = webAddress(show.feedUrl);
  if (id === null || !title || !feed) return null;
  const author = hostName(show.artistName);
  const genres = (Array.isArray(show.genres) ? show.genres : [])
    .slice(0, 8)
    .map((name) => clean(decode(clean(name, 80)), 40))
    // Apple files every show under this one too.
    .filter((name) => name && name !== "Podcasts");
  return {
    found: {
      ...{ key: `podcastindex:${id}`, title, authors: author ? [author] : [] },
      ...{ year: null, pages: null, coverId: null, editions: null },
    },
    known: { feed, picture: webAddress(show.artworkUrl600), genres },
  };
}

const plain = (text: string) =>
  fold(text)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
/** The service matches any of the words anywhere, so a title that was typed whole can come late. */
function rank(title: string, asked: string): number {
  const words = ` ${plain(title)} `;
  const wanted = ` ${plain(asked)} `;
  return words === wanted ? 0 : words.startsWith(wanted) ? 1 : words.includes(wanted) ? 2 : 3;
}

/** Shows, never episodes. The service answers once and has no further pages. */
export async function searchPodcasts(app: App, text: string): Promise<FoundPage> {
  const url = new URL("/search", app.network.podcasts ?? "http://off.invalid");
  url.searchParams.set("term", text);
  const reply = object(await searchOf(app, PODCASTS, url)).results;
  if (!Array.isArray(reply)) throw unreadable();
  const shows = reply
    .slice(0, 100)
    .map(readShow)
    .filter((show) => show !== null)
    .map((show) => ({ ...show, rank: rank(show.found.title, text) }))
    .sort((one, other) => one.rank - other.rank)
    .slice(0, MOST_RESULTS);
  offerWorks(app, PODCASTS, new Map(shows.map(({ found, known }) => [found.key, known])));
  const results = matchLibrary(
    app,
    "talk",
    shows.map(({ found }) => found),
  );
  return { total: results.length, results, next: null };
}

/** The show's own feed says the rest. It can be anywhere, so it is opened as carefully as a reader's link. */
export function podcastDetails(app: App, key: string): Promise<FoundDetails> {
  return detailsOf<Known>(app, PODCASTS, key, async ({ feed, picture, genres }, signal) => {
    const read = await openStart(app, feed, FEED_TYPES, FEED_BYTES, signal)
      .then(({ bytes, type, url }) => readFeed(decodeFeed(bytes, type), url))
      // What the search said is still worth having.
      .catch(() => null);
    const cover = read?.picture ?? picture;
    return {
      description: read?.description ?? null,
      genre: genres[0] ?? null,
      series: null,
      seriesPlace: null,
      tags: genres,
      edition: NO_FOUND_EDITION,
      creator: read?.host ?? null,
      facts: { kind: "podcast" },
      picture: cover && offerPicture(app, cover),
      partial: read === null,
    };
  });
}
