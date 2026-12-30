import "server-only";
import { Parser } from "htmlparser2";
import { clean, decode, readHtml } from "./describe";

/** What the feed of a podcast says about the show, as plain text. */
export interface FeedFacts {
  title: string;
  description: string | null;
  host: string | null;
  /** An address the feed named. Nothing has checked it yet. */
  picture: string | null;
}

const PIECE = 16 * 1024;
/** The parser slows down with nesting. Real feeds stay far below this. */
const DEEPEST = 200;
const LONGEST_MS = 500;
const MOST_LETTERS = 40_000;
const MOST_HOSTS = 5;
/** As many letters as the field for the host holds. */
const MOST_HOST_LETTERS = 300;
const DESCRIBED = ["description", "itunes:summary", "content:encoded"];
const CHANNEL = "rss/channel/";
const PERSON = `${CHANNEL}podcast:person`;
/** The parts of a show that are read, by where they stand. Episodes stand one level deeper. */
const READ = new Set(["title", ...DESCRIBED, "itunes:author", "image/url"].map((name) => CHANNEL + name));

/** A name as a feed gives it. Some hold an email address, and some a whole life story, which is no name. */
export function hostName(value: unknown): string {
  const name = clean(decode(clean(value, 400)), 400)
    .replace(/\S{1,100}@\S{1,100}/g, "")
    .replace(/^\s*\(([^()]*)\)\s*$/, "$1")
    .trim();
  return name.length <= 120 ? name : "";
}

function resolve(address: string | undefined, base: string): string | null {
  if (!address?.trim() || !URL.canParse(address.trim(), base)) return null;
  const url = new URL(address.trim(), base);
  return ["http:", "https:"].includes(url.protocol) ? url.href : null;
}

/** What is wanted from a feed. A place is the names of the tags around a part, such as "rss/channel/title". */
interface Wanted {
  opened?: (place: string, attributes: Record<string, string>) => void;
  isWanted: (place: string, attributes: Record<string, string>) => boolean;
  closed?: (place: string) => void;
  /** The part, with any markup that stood bare inside it. */
  said: (name: string, words: string) => void;
  most: number;
}

/** Read the parts of a feed as they arrive. Nothing in it is loaded. Returns false where reading should stop. */
function walk({ opened, closed, isWanted, said, most }: Wanted): (piece: string) => boolean {
  const path: string[] = [];
  let text: string | null = null;
  /** How deep the part being read stands. Some feeds put bare markup into a description. */
  let depth = 0;
  const parser = new Parser(
    {
      onopentag(name, attributes) {
        path.push(name.toLowerCase());
        if (text !== null) {
          if (text.length < most) text += `<${name}>`;
          return;
        }
        if (path.length > 4) return;
        const place = path.join("/");
        opened?.(place, attributes);
        if (!isWanted(place, attributes)) return;
        text = "";
        depth = path.length;
      },
      ontext(part) {
        if (text !== null && text.length < most) text += part;
      },
      onclosetag(tag) {
        const isInside = path.length > depth;
        const place = path.length <= 4 ? path.join("/") : "";
        path.pop();
        if (text === null) return closed?.(place);
        if (isInside) {
          if (text.length < most) text += `</${tag}>`;
          return;
        }
        const words = text.slice(0, most);
        text = null;
        said(place.slice(CHANNEL.length), words);
      },
    },
    { xmlMode: true, decodeEntities: true },
  );
  return (piece) => {
    parser.write(piece);
    return path.length < DEEPEST;
  };
}

/** Read the show and none of its episodes. The file may be cut off. */
export function readFeed(xml: string, address: string): FeedFacts | null {
  const said = new Map<string, string>();
  const hosts = new Set<string>();
  let square: string | undefined;
  const read = walk({
    most: MOST_LETTERS,
    opened(place, { href }) {
      if (place === "rss/channel/itunes:image") square ??= href;
    },
    isWanted(place, { role = "host" }) {
      // Whoever is named without a role is a host.
      if (place === PERSON) return /^(co-?)?host$/.test(role.trim().toLowerCase());
      return READ.has(place);
    },
    said(name, words) {
      if (name !== "podcast:person") {
        if (!said.has(name)) said.set(name, words);
      } else if (hosts.size < MOST_HOSTS && hostName(words)) hosts.add(hostName(words));
    },
  });
  const until = performance.now() + LONGEST_MS;
  for (let at = 0; at < xml.length && performance.now() < until; at += PIECE)
    if (!read(xml.slice(at, at + PIECE))) break;
  const title = clean(decode(clean(said.get("title"), 1000)), 500);
  if (!title) return null;
  const [description] = DESCRIBED.map((name) => readHtml(said.get(name), true) ?? "").sort(
    (one, other) => other.length - one.length,
  );
  // Whole names only.
  const named = [...hosts].reduce((all, name) => {
    const more = all ? `${all}, ${name}` : name;
    return more.length <= MOST_HOST_LETTERS ? more : all;
  }, "");
  return {
    title,
    description: description || null,
    host: named || hostName(said.get("itunes:author")) || null,
    picture: resolve(square, address) ?? resolve(said.get("image/url"), address),
  };
}

/** One episode as its feed gives it. The notes may still be HTML. */
export interface FeedEpisode {
  title: string;
  /** The day it came out where it was made, such as 2026-05-04. */
  date: string | null;
  /** The moment it came out, for sorting. */
  at: number | null;
  minutes: number | null;
  notes: string;
}

/** As many letters as the place of a Note holds. */
const EPISODE_TITLE = 200;
const EPISODE_NOTES = 8000;
const MOST_EPISODES = 5000;
/** Other work goes on between two stretches of a long feed. */
const STRETCH_MS = 20;
const EPISODES_MS = 4000;
const ITEM = `${CHANNEL}item/`;
const IN_ITEM = new Set(["title", "itunes:title", "pubdate", "itunes:duration", ...DESCRIBED]);

function whenOf(value = ""): { date: string; at: number } | null {
  const said = value.trim();
  // The parser knows only some names of time zones. Without one, the hour can be off and the day is still right.
  const at = Date.parse(said) || Date.parse(said.replace(/\s[a-z]{2,5}$/i, " UTC"));
  const year = new Date(at).getUTCFullYear();
  if (!(year >= 1990 && year <= 2100)) return null;
  // The day as it is written. In another time zone it can be the one before or after.
  const [, day, rest] = /(\d{1,2})(\s+[a-z]{3,9}\s+\d{4})\b/i.exec(said) ?? [];
  const iso = /^\d{4}-\d{2}-\d{2}/.exec(said)?.[0];
  const written = Date.parse(iso ?? (day ? `${day}${rest} UTC` : said));
  return { at, date: new Date(written || at).toISOString().slice(0, 10) };
}
/** A copy of its own. A piece of a long text would keep all of that text in memory. */
const copied = (text: string) => Buffer.from(text, "utf8").toString("utf8");
/** Seconds, or hours, minutes and seconds with colons. */
function minutesOf(value: string | undefined): number | null {
  const time = value?.trim() ?? "";
  if (!/^\d{1,6}(:\d{1,2}){0,2}(\.\d+)?$/.test(time)) return null;
  const seconds = time.split(":").reduce((all, part) => all * 60 + Number(part), 0);
  return seconds > 0 && seconds < 360_000 ? Math.max(1, Math.round(seconds / 60)) : null;
}

/** Read the episodes of a show, the newest first. The file may be cut off, and then its last episode is left out. */
export async function readEpisodes(xml: string): Promise<{ episodes: FeedEpisode[]; isCut: boolean }> {
  const episodes: FeedEpisode[] = [];
  let item = new Map<string, string>();
  const finish = () => {
    const title = [item.get("title"), item.get("itunes:title")]
      .map((words) => clean(decode(clean(words, 1000)), EPISODE_TITLE))
      .find(Boolean);
    if (title) {
      const [notes = ""] = DESCRIBED.map((name) => item.get(name) ?? "").sort(
        (one, other) => other.length - one.length,
      );
      const { date = null, at = null } = whenOf(item.get("pubdate")) ?? {};
      const minutes = minutesOf(item.get("itunes:duration"));
      episodes.push({ title: copied(title), date, at, minutes, notes: copied(notes) });
    }
    item = new Map();
  };
  const read = walk({
    most: EPISODE_NOTES,
    isWanted: (place) => place.startsWith(ITEM) && IN_ITEM.has(place.slice(ITEM.length)),
    said(name, words) {
      const part = name.slice("item/".length);
      if (!item.has(part)) item.set(part, words);
    },
    closed: (place) => place === "rss/channel/item" && finish(),
  });
  const until = performance.now() + EPISODES_MS;
  let next = performance.now() + STRETCH_MS;
  let isCut = false;
  for (let at = 0; at < xml.length; at += PIECE) {
    isCut = !read(xml.slice(at, at + PIECE)) || episodes.length >= MOST_EPISODES || performance.now() > until;
    if (isCut) break;
    if (performance.now() < next) continue;
    await new Promise((resolve) => setImmediate(resolve));
    next = performance.now() + STRETCH_MS;
  }
  // Most feeds start with the newest. One without days keeps its own order.
  if (episodes.every(({ at }) => at !== null)) episodes.sort((one, other) => other.at! - one.at!);
  return { episodes, isCut };
}

/** Turn a feed's bytes into text by the name its header or its first line gives. */
export function decodeFeed(bytes: Buffer, contentType: string): string {
  const named =
    /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1] ??
    /^[^<]{0,3}<\?xml[^>]{0,100}encoding\s*=\s*["']([\w-]+)/i.exec(
      bytes.subarray(0, 200).toString("latin1"),
    )?.[1];
  try {
    return new TextDecoder(named ?? "utf-8").decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}
