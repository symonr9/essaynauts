import "server-only";
import { z } from "zod";
import { checkFacts, type WorkFacts } from "@/features/library/shared/media";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { type Found, type FoundDetails, type FoundPage, MAX_PAGES, PAGE_RESULTS } from "../shared/lookup";
import { clean, NO_FOUND_EDITION, readDescription, whole } from "./describe";
import { matchLibrary } from "./match";
import {
  deadline,
  detailsOf,
  getRecord,
  offerWorks,
  problems,
  ready,
  searchTurn,
  type Service,
  stateOf,
  stillOn,
  turnOf,
} from "./service";

type Kind = "film" | "game" | "talk";
const NOUNS: Record<Kind, string> = { film: "movie", game: "game", talk: "podcast" };
/** One queue for all, because Wikidata sees one visitor. The noun only changes what the reader is told. */
const serviceFor = (kind: Kind): Service => ({
  id: "wikidata",
  name: "Wikidata",
  noun: NOUNS[kind],
  origins: ({ items, articles }) => [items, articles],
  allows: ({ hostname }) => hostname === "www.wikidata.org" || hostname === "en.wikipedia.org",
  contact: () => false,
  spacing: 250,
});
const SERVICE: Record<Kind, Service> = {
  film: serviceFor("film"),
  game: serviceFor("game"),
  talk: serviceFor("talk"),
};

/** Records of twelve well-known films can pass five megabytes, because each fact carries its sources. */
const ITEMS_BYTES = 16 * 1024 * 1024;
/** The most items Wikidata names in one reply. */
const MOST_ITEMS = 50;
const CREATORS = 4;
const ITEM = /^Q[1-9]\d{0,11}$/;

/** What an item must be. Wikidata files a film under its own kind only, so the usual kinds are listed. */
const KINDS: Record<Kind, string[]> = {
  // Film, television film, short, animated, animated feature, documentary, silent, anime film and 3D film.
  film: ["Q11424", "Q506240", "Q24862", "Q202866", "Q29168811", "Q93204", "Q226730", "Q20650540", "Q229390"],
  // Video game, expansion, remake, remaster and compilation.
  game: ["Q7889", "Q209163", "Q4393107", "Q65963104", "Q16070115"],
  // Podcast show and audio podcast. An episode is no entry of its own.
  talk: ["Q24634210", "Q24633474"],
};
const GAME_FORMS: Record<string, string> = {
  Q209163: "expansion",
  Q4393107: "remake",
  Q65963104: "remaster",
};

interface Statement {
  rank?: string;
  mainsnak?: { datavalue?: { value?: unknown } };
  qualifiers?: Record<string, { datavalue?: { value?: unknown } }[]>;
}
const statement = z.looseObject({
  rank: z.string().optional(),
  mainsnak: z.looseObject({ datavalue: z.looseObject({ value: z.unknown() }).optional() }).optional(),
});
const label = z.looseObject({ value: z.string() });
const entity = z.looseObject({
  id: z.string().regex(ITEM),
  labels: z.record(z.string(), label).optional(),
  // A record without any facts has an empty list here in place of an object.
  claims: z.union([z.record(z.string(), z.array(z.unknown())), z.array(z.unknown())]).optional(),
  sitelinks: z
    .union([z.record(z.string(), z.looseObject({ title: z.string() })), z.array(z.unknown())])
    .optional(),
});
type Entity = z.output<typeof entity>;

/** Statements that count: the preferred ones when there are any, and never one marked as wrong. */
function statements(item: Entity, property: string): Statement[] {
  const all = Array.isArray(item.claims) ? [] : (item.claims?.[property] ?? []);
  const kept = all
    .slice(0, 500)
    .map((one) => statement.safeParse(one).data as Statement | undefined)
    .filter((one) => one !== undefined && one.rank !== "deprecated") as Statement[];
  const preferred = kept.filter((one) => one.rank === "preferred");
  return preferred.length ? preferred : kept;
}
const valueOf = (one: Statement) => one.mainsnak?.datavalue?.value;
function itemsIn(item: Entity, property: string, most: number): string[] {
  const ids = statements(item, property).map((one) => (valueOf(one) as { id?: unknown } | undefined)?.id);
  return [...new Set(ids.filter((id): id is string => typeof id === "string" && ITEM.test(id)))].slice(
    0,
    most,
  );
}

/** Who made it. A podcast is known by its host, or else by who created it. */
const MAKERS: Record<Kind, string[]> = { film: ["P57"], game: ["P178"], talk: ["P371", "P170"] };
const makersOf = (item: Entity, kind: Kind) =>
  MAKERS[kind].map((property) => itemsIn(item, property, CREATORS)).find((ids) => ids.length) ?? [];

/** The year it first came out. Every country and festival has its own date. A podcast can have a start instead. */
function firstYear(item: Entity, kind: Kind): number | null {
  const dated = statements(item, "P577");
  const years = (dated.length || kind !== "talk" ? dated : statements(item, "P580")).flatMap((one) => {
    const value = valueOf(one) as { time?: unknown; precision?: unknown } | undefined;
    const found = /^\+(\d{4})-/.exec(typeof value?.time === "string" ? value.time : "");
    // Nine means that at least the year is known.
    return found && typeof value?.precision === "number" && value.precision >= 9 ? [Number(found[1])] : [];
  });
  return years.length ? whole(Math.min(...years), 1, 9999) : null;
}

const MINUTES: Record<string, number> = { Q7727: 1, Q25235: 60, Q11574: 1 / 60 };
function runtime(item: Entity): number | null {
  for (const one of statements(item, "P2047")) {
    const value = valueOf(one) as { amount?: unknown; unit?: unknown } | undefined;
    const unit = MINUTES[String(value?.unit).split("/").pop()!];
    const minutes = unit ? Math.round(Number(value?.amount) * unit) : Number.NaN;
    if (minutes >= 1 && minutes <= 10_000) return minutes;
  }
  return null;
}

function titleOf(item: Entity): string {
  const { en, mul, ...others } = item.labels ?? {};
  const given = statements(item, "P1476").map(
    (one) => (valueOf(one) as { text?: unknown } | undefined)?.text,
  );
  return (
    [en?.value, mul?.value, given[0], Object.values(others)[0]?.value]
      .map((name) => clean(name, 500))
      .find(Boolean) ?? ""
  );
}

/** What a search learns about an item. The rest are numbers of other items, named only when the reader picks it. */
interface Known {
  runtime: number | null;
  article: string | null;
  form: string | null;
  seriesPlace: number | null;
  named: Record<Role, string[]>;
}
const ROLES = {
  genre: ["P136", 5],
  cast: ["P161", 8],
  countries: ["P495", 4],
  languages: ["P364", 4],
  platforms: ["P400", 12],
  publisher: ["P123", 2],
  modes: ["P404", 4],
  series: ["P179", 1],
} as const;
type Role = keyof typeof ROLES;

function readItem(item: Entity, kind: Kind) {
  const title = titleOf(item);
  if (!title) return null;
  const creators = makersOf(item, kind);
  const inSeries = statements(item, "P179")[0]?.qualifiers?.P1545?.[0]?.datavalue?.value;
  const place =
    typeof inSeries === "string" && /^\d{1,3}(\.\d{1,2})?$/.test(inSeries) ? Number(inSeries) : null;
  const article = Array.isArray(item.sitelinks) ? null : clean(item.sitelinks?.enwiki?.title, 300) || null;
  const known: Known = {
    runtime: kind === "film" ? runtime(item) : null,
    article,
    form:
      itemsIn(item, "P31", 10)
        .map((id) => GAME_FORMS[id])
        .find(Boolean) ?? null,
    seriesPlace: place,
    named: Object.fromEntries(
      Object.entries(ROLES).map(([role, [property, most]]) => [role, itemsIn(item, property, most)]),
    ) as Known["named"],
  };
  return { id: item.id, title, creators, year: firstYear(item, kind), known };
}

/** Ask Wikidata's API. It reports a wrong or refused request inside an ordinary reply. */
async function ask(
  app: App,
  service: Service,
  origin: string,
  query: Record<string, string>,
  signal: AbortSignal,
  limit?: number,
) {
  const url = new URL("/w/api.php", origin);
  for (const [name, value] of Object.entries({ format: "json", formatversion: "2", ...query }))
    url.searchParams.set(name, value);
  const reply = await getRecord(app, service, url, signal, limit);
  if (reply.error) throw problems(service).busy();
  return reply;
}

async function entities(app: App, service: Service, ids: string[], props: string, signal: AbortSignal) {
  if (!ids.length) return new Map<string, Entity>();
  const query = {
    action: "wbgetentities",
    ids: ids.join("|"),
    props,
    languages: "en|mul",
    sitefilter: "enwiki",
  };
  const reply = await ask(app, service, app.network.items!, query, signal, ITEMS_BYTES);
  const found = z.record(z.string(), z.unknown()).safeParse(reply.entities).data;
  if (!found) throw problems(service).unreadable();
  return new Map(
    Object.values(found)
      .map((item) => entity.safeParse(item).data)
      .filter((item) => item !== undefined)
      .map((item) => [item.id, item]),
  );
}

/** The search has its own language. What the reader typed is only ever words to it. */
export const searchWords = (text: string): string =>
  text
    .toLowerCase()
    .replace(/["\\:~*?!|()[\]{}^<>=/+]/g, " ")
    .replace(/(^|\s)-+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const hits = z.object({
  query: z.object({
    searchinfo: z.object({ totalhits: z.number() }).partial().optional(),
    search: z.array(z.object({ title: z.string() })).max(MOST_ITEMS),
  }),
});

export async function searchItems(app: App, kind: Kind, text: string, page = 1): Promise<FoundPage> {
  const service = SERVICE[kind];
  ready(app, service);
  const words = searchWords(text);
  if (!words) return { total: 0, results: [], next: null };
  const turn = turnOf(app);
  const done = await searchTurn(app, service);
  try {
    // One limit for the whole search.
    const signal = deadline(app);
    const reply = await ask(
      app,
      service,
      app.network.items!,
      {
        action: "query",
        list: "search",
        srsearch: `${words} haswbstatement:${KINDS[kind].map((id) => `P31=${id}`).join("|")}`,
        srnamespace: "0",
        srlimit: String(PAGE_RESULTS),
        sroffset: String((page - 1) * PAGE_RESULTS),
        srprop: "",
        srinfo: "totalhits",
      },
      signal,
    );
    const { data } = hits.safeParse(reply);
    if (!data) throw problems(service).unreadable();
    const ids = data.query.search.map(({ title }) => title).filter((id) => ITEM.test(id));
    const items = await entities(app, service, ids, "labels|claims|sitelinks", signal);
    const read = ids
      .map((id) => items.get(id))
      .map((item) => item && readItem(item, kind))
      .filter((item) => item !== null && item !== undefined);
    const makers = [...new Set(read.flatMap(({ creators }) => creators))].slice(0, MOST_ITEMS);
    const names = await entities(app, service, makers, "labels", signal);
    stillOn(app, service, turn);
    const results = read.map(({ id, title, year, creators }): Omit<Found, "inLibrary"> => ({
      key: `wikidata:${id}`,
      title,
      authors: creators
        .map((maker) => names.get(maker))
        .map((maker) => (maker ? titleOf(maker).slice(0, 100) : ""))
        .filter(Boolean),
      year,
      pages: null,
      coverId: null,
      editions: null,
    }));
    offerWorks(app, service, new Map(read.map(({ id, known }) => [`wikidata:${id}`, { kind, ...known }])));
    const total = whole(data.query.searchinfo?.totalhits, 0, 1e9) ?? results.length;
    const more = ids.length === PAGE_RESULTS && page < MAX_PAGES && page * PAGE_RESULTS < total;
    return { total, results: matchLibrary(app, kind, results), next: more ? page + 1 : null };
  } finally {
    done();
  }
}

const PARAGRAPHS = 2;
/** The opening of its English article. */
async function opening(app: App, service: Service, title: string, signal: AbortSignal) {
  const reply = await ask(
    app,
    service,
    app.network.articles!,
    {
      action: "query",
      prop: "extracts",
      exintro: "1",
      explaintext: "1",
      redirects: "1",
      titles: title,
    },
    signal,
  );
  const page = z
    .object({ query: z.object({ pages: z.array(z.object({ extract: z.string().optional() })) }) })
    .safeParse(reply).data?.query.pages[0];
  const text = readDescription(page?.extract);
  return text?.split(/\n+/).slice(0, PARAGRAPHS).join("\n\n") ?? null;
}

/** "Science fiction film" says "film" once too often beside a movie. */
const genreOf = (name: string) => {
  const short = name.replace(/ (film|video game|game)$/i, "") || name;
  return short[0]!.toUpperCase() + short.slice(1);
};

export function itemDetails(app: App, key: string): Promise<FoundDetails> {
  const found = stateOf(app, SERVICE.film).works.get(key) as { kind: Kind } | undefined;
  const service = SERVICE[found?.kind ?? "film"];
  return detailsOf(app, service, key, async ({ kind, ...known }: Known & { kind: Kind }, signal) => {
    let failure: unknown = null;
    const attempt = async <T>(work: () => Promise<T>, otherwise: T): Promise<T> => {
      try {
        return await work();
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        failure ??= error;
        return otherwise;
      }
    };
    const ids = [...new Set(Object.values(known.named).flat())].slice(0, MOST_ITEMS);
    const names = await attempt(
      () => entities(app, service, ids, "labels", signal),
      new Map<string, Entity>(),
    );
    const { article } = known;
    const description = article ? await attempt(() => opening(app, service, article, signal), null) : null;
    const named = (role: Role) =>
      known.named[role]
        .map((id) => names.get(id))
        .map((item) => (item ? titleOf(item) : ""))
        .filter(Boolean);
    const all = (role: Role) => named(role).join(", ").slice(0, 500);
    const facts: WorkFacts =
      kind === "film"
        ? {
            ...(known.runtime ? { runtime: known.runtime } : {}),
            cast: all("cast"),
            countries: all("countries"),
            languages: all("languages"),
          }
        : kind === "talk"
          ? { kind: "podcast" }
          : {
              platforms: all("platforms"),
              publisher: all("publisher"),
              modes: all("modes"),
              ...(known.form ? { form: known.form } : {}),
            };
    const genres = [...new Set(named("genre").map((name) => genreOf(name.slice(0, 40))))];
    const series = named("series")[0]?.slice(0, 200) ?? null;
    return {
      description,
      genre: genres[0] ?? null,
      series,
      seriesPlace: series ? known.seriesPlace : null,
      tags: genres,
      edition: NO_FOUND_EDITION,
      facts: checkFacts(kind, facts) ?? {},
      partial: failure !== null,
    };
  });
}
