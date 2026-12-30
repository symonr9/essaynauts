import "server-only";
import { Parser } from "htmlparser2";
import { cleanAddress, siteOf } from "@/features/library/shared/address";
import { isCalendarDate, type Paged, type WorkFacts } from "@/features/library/shared/media";
import type { FoundDetails } from "../shared/lookup";
import { clean, decode, NO_FOUND_EDITION, readHtml, whole } from "./describe";

/** What one page says about itself, as plain text. */
export interface PageFacts {
  title: string;
  url: string;
  year: number | null;
  /** An address the page named. Nothing has checked it yet. */
  picture: string | null;
  details: FoundDetails;
}

const MOST_METAS = 500;
const MOST_SCRIPTS = 20;
const MOST_NODES = 2000;
/**
 * The parser slows down with the square of the nesting, and one page must not hold up the whole app. So the page goes
 * in piece by piece until it nests too deep or takes too long. Real pages stay far below both.
 */
const PIECE = 16 * 1024;
const DEEPEST = 1000;
const LONGEST_MS = 500;
const MAX_AUTHOR = 300;
const MOST_TAGS = 5;
/** A usual reading speed, in words a minute. */
const PACE = 230;
/** Fewer words than this are a teaser or a page built by a script, not the article. */
const FEWEST_WORDS = 150;

interface Collected {
  metas: Map<string, string[]>;
  title: string;
  canonical: string;
  scripts: string[];
  /** Words in paragraphs, inside an article element and anywhere. */
  articleWords: number;
  words: number;
}

/** Read the parts that describe a page. Nothing in it runs and nothing it names is loaded. */
function collect(html: string): Collected {
  const found: Collected = {
    metas: new Map(),
    title: "",
    canonical: "",
    scripts: [],
    articleWords: 0,
    words: 0,
  };
  let total = 0;
  let depth = 0;
  let isTitle = false;
  let hasTitle = false;
  let script: string[] | null = null;
  let hidden = 0;
  let article = 0;
  let paragraph = 0;
  const parser = new Parser(
    {
      onopentag(name, attributes) {
        depth++;
        if (name === "meta") {
          const key = (attributes.property ?? attributes.name ?? attributes.itemprop ?? "").toLowerCase();
          const { content } = attributes;
          if (!key || !content || ++total > MOST_METAS) return;
          found.metas.set(key, [...(found.metas.get(key) ?? []), content]);
        } else if (name === "link") {
          const kinds = (attributes.rel ?? "").toLowerCase().split(/\s+/);
          if (kinds.includes("canonical")) found.canonical ||= attributes.href ?? "";
        } else if (name === "title") isTitle = !hasTitle && !hidden;
        else if (name === "script") {
          const isData = (attributes.type ?? "").trim().toLowerCase() === "application/ld+json";
          if (isData && found.scripts.length < MOST_SCRIPTS) script = [];
        } else if (name === "svg") hidden++;
        else if (name === "article") article++;
        else if (name === "p") paragraph++;
      },
      ontext(text) {
        if (script) script.push(text);
        else if (isTitle) found.title += text;
        else if (paragraph) {
          const words = text.match(/\S+/g)?.length ?? 0;
          found.words += words;
          if (article) found.articleWords += words;
        }
      },
      onclosetag(name) {
        depth--;
        if (name === "script" && script) {
          found.scripts.push(script.join(""));
          script = null;
        } else if (name === "title" && isTitle) {
          isTitle = false;
          hasTitle = true;
        } else if (name === "svg") hidden = Math.max(0, hidden - 1);
        else if (name === "article") article = Math.max(0, article - 1);
        else if (name === "p") paragraph = Math.max(0, paragraph - 1);
      },
    },
    { decodeEntities: true },
  );
  const until = performance.now() + LONGEST_MS;
  for (let at = 0; at < html.length && depth < DEEPEST && performance.now() < until; at += PIECE)
    parser.write(html.slice(at, at + PIECE));
  parser.end();
  return found;
}

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const listOf = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
const KINDS: Record<Paged, RegExp> = {
  article: /(Article|Posting|Report)$/,
  talk: /^(Podcast(Series|Season|Episode)|RadioSeries|RadioEpisode|VideoObject|AudioObject)$/,
};
const typesOf = (item: Fields) =>
  listOf(item["@type"]).filter((type): type is string => typeof type === "string");

/** The first article or talk the page describes in its structured data, wherever it is nested. */
function structured(scripts: string[], medium: Paged): Fields {
  let left = MOST_NODES;
  for (const script of scripts) {
    let queue: unknown[];
    try {
      queue = [JSON.parse(script)];
    } catch {
      continue;
    }
    while (queue.length && left-- > 0) {
      const item = queue.shift();
      if (Array.isArray(item)) queue.push(...item.slice(0, left));
      else if (isFields(item)) {
        if (typesOf(item).some((type) => KINDS[medium].test(type))) return item;
        queue.push(...[item["@graph"], item.mainEntity, item.mainEntityOfPage].filter(Boolean));
      }
    }
  }
  return {};
}

const text = (value: unknown, max: number) =>
  clean(typeof value === "string" ? decode(value.slice(0, 20_000)) : "", max);
/** A name given as text or as a person or an organization. */
const nameOf = (value: unknown) => text(isFields(value) ? value.name : value, 200);
/** A profile address or a handle is not a name. */
const isName = (name: string) => name !== "" && !/^(https?:|www\.|@)/i.test(name);

function writers(names: string[]): string | null {
  const seen = new Set<string>();
  let all = "";
  for (const raw of names) {
    const name = raw.replace(/^by\s+/i, "");
    if (!isName(name) || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    const more = all ? `${all}, ${name}` : name;
    // Whole names only, as many as the field holds.
    if (more.length > MAX_AUTHOR) break;
    all = more;
  }
  return all || null;
}

/** The day as the page wrote it. Turning it into another time zone could move it. */
function dayOf(values: unknown[]): string | null {
  for (const value of values) {
    const day = /^(\d{4})[-/](\d{2})[-/](\d{2})(?!\d)/.exec(text(value, 40));
    if (!day) continue;
    const date = `${day[1]}-${day[2]}-${day[3]}`;
    if (isCalendarDate(date)) return date;
  }
  return null;
}

/** "The title | The site" says the name of the site once too often. Sites also go by part of their address. */
function withoutSite(title: string, site: string, host: string): string {
  const [, start, end] = /^(.{4,})\s[|\-–—:·•»]\s([^|–—·•»]+)$/s.exec(title) ?? [];
  if (!start || !end) return title;
  const last = end.trim().toLowerCase();
  const isSite = [site.toLowerCase(), host, ...host.split(".").slice(0, -1)].includes(last);
  return isSite ? start.trim() : title;
}

function resolve(address: unknown, base: string): string | null {
  if (typeof address !== "string" || !address.trim() || address.length > 4000) return null;
  try {
    return new URL(address.trim(), base).href;
  } catch {
    return null;
  }
}

/** The page's own address for itself, trusted only on its own site. A front page is a common mistake there. */
function addressOf(canonical: string, asked: string, reached: string): string {
  const here = cleanAddress(reached) ?? asked;
  const own = cleanAddress(resolve(canonical, reached) ?? "");
  if (
    own &&
    siteOf(own) === siteOf(here) &&
    (new URL(own).pathname !== "/" || new URL(here).pathname === "/")
  )
    return own;
  // A short link leads to another site. On the same site, the reader's link is the one they know.
  return siteOf(here) === siteOf(asked) ? asked : here;
}

/** Minutes from a length such as PT1H2M31S, or from a number of seconds. */
function minutesOf(values: unknown[]): number | null {
  for (const value of values) {
    const length = text(value, 40);
    const parts = /^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)(?:\.\d+)?S)?$/.exec(length);
    const [days, hours, minutes, seconds] = (parts?.slice(1) ?? []).map((part) => Number(part ?? 0));
    const all = parts
      ? days! * 86_400 + hours! * 3600 + minutes! * 60 + seconds!
      : /^\d+$/.test(length)
        ? Number(length)
        : 0;
    if (all > 0 && all <= 10_000 * 60) return Math.ceil(all / 60);
  }
  return null;
}

/** What only a talk has. A video of a sermon is a sermon, so the reader has the last word on its kind. */
function talkFacts(types: string[], meta: (...names: string[]) => string[], duration: unknown): WorkFacts {
  const form = types.some((type) => type.startsWith("Podcast"))
    ? "podcast"
    : types.includes("VideoObject") || meta("og:type").some((type) => /^video\b/i.test(type))
      ? "video"
      : null;
  const minutes = minutesOf([duration, ...meta("og:video:duration", "video:duration", "music:duration")]);
  return { ...(form && { kind: form }), ...(minutes && { runtime: minutes }) };
}

/** Everything a page says about its article or talk. `asked` is the link and `reached` is where it led. */
export function readPage(html: string, asked: string, reached: string, medium: Paged = "article"): PageFacts {
  const page = collect(html);
  const data = structured(page.scripts, medium);
  const meta = (...names: string[]) => names.flatMap((name) => page.metas.get(name) ?? []);
  const site =
    [text(meta("og:site_name")[0], 200), nameOf(listOf(data.publisher)[0])].find(isName) ?? siteOf(reached);
  // Some sites put a summary in the headline of their structured data, so what they show in a preview comes first.
  const titles = [
    ...meta("og:title", "twitter:title", "citation_title"),
    data.headline,
    data.name,
    page.title,
  ];
  const title = titles.map((one) => text(one, 500)).find(Boolean) ?? "";
  const described = [data.description, ...meta("og:description", "description", "twitter:description")];
  const named = listOf(data.author ?? data.creator)
    .slice(0, 50)
    .map(nameOf);
  const published = dayOf([
    data.datePublished,
    data.uploadDate,
    ...meta("article:published_time", "citation_publication_date", "citation_date", "datepublished", "date"),
  ]);
  const words = page.articleWords >= FEWEST_WORDS ? page.articleWords : page.words;
  const counted = whole(Number(data.wordCount), 1, 1_000_000) ?? (words >= FEWEST_WORDS ? words : null);
  const facts: WorkFacts = {
    site,
    ...(published && { published }),
    ...(medium === "talk"
      ? talkFacts(typesOf(data), meta, data.duration)
      : counted && { minutes: Math.max(1, Math.round(counted / PACE)) }),
  };
  const pictures = [
    ...meta("og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src"),
    ...listOf(data.image)
      .slice(0, 10)
      .map((image) => (isFields(image) ? (image.url ?? image.contentUrl) : image)),
  ];
  const tags = new Map<string, string>();
  for (const tag of [...meta("article:tag"), ...listOf(data.keywords).slice(0, 50)]) {
    const name = text(tag, 200);
    if (name && name.length <= 40 && !name.includes(",") && tags.size < MOST_TAGS)
      tags.set(name.toLowerCase(), name);
  }
  return {
    title: withoutSite(title, site, siteOf(reached)),
    url: addressOf(page.canonical, asked, reached),
    year: published ? Number(published.slice(0, 4)) : null,
    picture: pictures.map((one) => resolve(one, reached)).find(Boolean) ?? null,
    details: {
      description: described.map((one) => readHtml(one)).find(Boolean) ?? null,
      genre: null,
      series: null,
      seriesPlace: null,
      tags: [...tags.values()],
      edition: NO_FOUND_EDITION,
      creator:
        writers(named) ??
        writers(
          meta("citation_author", "author", "article:author", "parsely-author").map((one) => text(one, 200)),
        ),
      facts,
      partial: false,
    },
  };
}

/** Turn a page's bytes into text by the name its header or its first lines give. */
export function decodePage(bytes: Buffer, contentType: string): string {
  const named =
    /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1] ??
    /<meta[^>]{0,200}charset\s*=\s*["']?([\w-]+)/i.exec(bytes.subarray(0, 2048).toString("latin1"))?.[1];
  try {
    return new TextDecoder(named ?? "utf-8").decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}
