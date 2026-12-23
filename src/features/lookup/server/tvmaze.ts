import "server-only";
import { checkFacts, type WorkFacts } from "@/features/library/shared/media";
import type { App } from "@/server/platform/app";
import { type Found, type FoundDetails, type FoundPage, SHOW_KEY } from "../shared/lookup";
import { clean, NO_FOUND_EDITION, readHtml, whole } from "./describe";
import { matchLibrary } from "./match";
import { detailsOf, getRecord, offerWorks, problems, type Service, searchOf } from "./service";

export const TVMAZE: Service = {
  id: "tvmaze",
  name: "TVmaze",
  noun: "TV show",
  origins: ({ shows }) => [shows],
  allows: ({ hostname }) => hostname === "api.tvmaze.com",
  contact: () => false,
  // It allows 20 requests in 10 seconds.
  spacing: 500,
};
const { unreadable } = problems(TVMAZE);

type Json = Record<string, unknown>;
const object = (value: unknown): Json => (typeof value === "object" && value !== null ? (value as Json) : {});
const list = (value: unknown, most: number): Json[] =>
  Array.isArray(value) ? value.slice(0, most).map(object) : [];
const yearOf = (value: unknown): number | null => {
  const found = /^(\d{4})-\d\d-\d\d$/.exec(clean(value, 10));
  return found ? whole(Number(found[1]), 1, 9999) : null;
};
const networkOf = (show: Json) =>
  clean(object(show.network).name, 100) || clean(object(show.webChannel).name, 100);

function readShow(value: unknown): Omit<Found, "inLibrary"> | null {
  const show = object(object(value).show);
  const id = whole(show.id, 1, 9_999_999_999);
  const title = clean(show.name, 500);
  if (id === null || !title) return null;
  return {
    key: `tvmaze:${id}`,
    title,
    authors: [],
    year: yearOf(show.premiered),
    pages: null,
    // TVmaze has posters and prefers links to copies of them.
    coverId: null,
    editions: null,
    note: networkOf(show) || null,
  };
}

/** TVmaze answers with its ten best matches and has no further pages. */
export async function searchShows(app: App, text: string): Promise<FoundPage> {
  const url = new URL("/search/shows", app.network.shows ?? "http://off.invalid");
  url.searchParams.set("q", text);
  const reply = await searchOf(app, TVMAZE, url);
  if (!Array.isArray(reply)) throw unreadable();
  const results = reply
    .slice(0, 50)
    .map(readShow)
    .filter((show) => show !== null);
  offerWorks(app, TVMAZE, new Map(results.map(({ key }) => [key, null])));
  return { total: results.length, results: matchLibrary(app, "show", results), next: null };
}

/** Seasons that have started. One that is only announced is not there to watch. */
function readSeasons(seasons: Json[], today: string): WorkFacts {
  const started = seasons.filter(({ premiereDate }) => {
    const date = clean(premiereDate, 10);
    return date && date <= today;
  });
  const episodes = started.map(({ episodeOrder }) => whole(episodeOrder, 1, 10_000));
  return {
    ...(started.length ? { seasons: started.length } : {}),
    ...(started.length && !episodes.includes(null)
      ? { episodes: episodes.reduce<number>((total, count) => total + count!, 0) }
      : {}),
  };
}

export function showDetails(app: App, key: string): Promise<FoundDetails> {
  return detailsOf(app, TVMAZE, key, async (_known, signal) => {
    const url = new URL(`/shows/${SHOW_KEY.exec(key)![1]}`, app.network.shows!);
    url.searchParams.append("embed[]", "seasons");
    url.searchParams.append("embed[]", "crew");
    const show = await getRecord(app, TVMAZE, url, signal);
    if (whole(show.id, 1, 9_999_999_999) === null) throw unreadable();
    const more = object(show._embedded);
    const genres = (Array.isArray(show.genres) ? show.genres : [])
      .slice(0, 8)
      .map((name) => clean(name, 40))
      .filter(Boolean);
    const creators = list(more.crew, 500)
      .filter(({ type }) => type === "Creator")
      .map(({ person }) => clean(object(person).name, 100))
      .filter(Boolean);
    const state = { Ended: "ended", Running: "running" }[clean(show.status, 40)];
    const network = networkOf(show);
    const runtime = whole(show.averageRuntime, 1, 10_000) ?? whole(show.runtime, 1, 10_000);
    const endYear = yearOf(show.ended);
    const facts: WorkFacts = {
      ...readSeasons(list(more.seasons, 1000), app.timestamp().slice(0, 10)),
      ...(runtime ? { runtime } : {}),
      ...(network ? { network } : {}),
      ...(endYear ? { endYear } : {}),
      ...(state ? { state } : {}),
    };
    return {
      description: readHtml(show.summary),
      genre: genres[0] ?? null,
      series: null,
      seriesPlace: null,
      tags: genres,
      edition: { ...NO_FOUND_EDITION, language: clean(show.language, 100) || null },
      creator: [...new Set(creators)].slice(0, 5).join(", ") || null,
      facts: checkFacts("show", facts) ?? {},
      partial: false,
    };
  });
}
