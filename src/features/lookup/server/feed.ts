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
/** The parts of a show that are read, by where they stand. Episodes stand one level deeper. */
const READ = new Set(
  ["title", ...DESCRIBED, "itunes:author", "podcast:person", "image/url"].map(
    (name) => `rss/channel/${name}`,
  ),
);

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

/** Read the show and none of its episodes. The file may be cut off. Nothing in it is loaded. */
export function readFeed(xml: string, address: string): FeedFacts | null {
  const said = new Map<string, string>();
  const hosts = new Set<string>();
  const path: string[] = [];
  let square: string | undefined;
  let text: string | null = null;
  /** How deep the part being read stands. Some feeds put bare markup into a description. */
  let depth = 0;
  const parser = new Parser(
    {
      onopentag(name, attributes) {
        path.push(name.toLowerCase());
        if (text !== null) {
          if (text.length < MOST_LETTERS) text += `<${name}>`;
          return;
        }
        const place = path.length <= 4 ? path.join("/") : "";
        if (place === "rss/channel/itunes:image") square ??= attributes.href;
        const role = (attributes.role ?? "host").trim().toLowerCase();
        // Whoever is named without a role is a host.
        const isWanted = READ.has(place) && (path[2] !== "podcast:person" || /^(co-?)?host$/.test(role));
        if (!isWanted) return;
        text = "";
        depth = path.length;
      },
      ontext(part) {
        if (text !== null && text.length < MOST_LETTERS) text += part;
      },
      onclosetag(tag) {
        const name = path.slice(2).join("/");
        const isInside = path.length > depth;
        path.pop();
        if (text === null) return;
        if (isInside) {
          if (text.length < MOST_LETTERS) text += `</${tag}>`;
          return;
        }
        const words = text;
        text = null;
        if (name !== "podcast:person") {
          if (!said.has(name)) said.set(name, words);
        } else if (hosts.size < MOST_HOSTS && hostName(words)) hosts.add(hostName(words));
      },
    },
    { xmlMode: true, decodeEntities: true },
  );
  const until = performance.now() + LONGEST_MS;
  for (let at = 0; at < xml.length && path.length < DEEPEST && performance.now() < until; at += PIECE)
    parser.write(xml.slice(at, at + PIECE));
  const title = clean(decode(clean(said.get("title"), 1000)), 500);
  if (!title) return null;
  const [description] = DESCRIBED.map((name) => readHtml(said.get(name)) ?? "").sort(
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
