import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import type { z } from "zod";
import { type CleanImage, cleanImage, MAX_IMAGE_BYTES } from "@/features/essays/server/images";
import { cleanAddress, sameAddresses } from "@/features/library/shared/address";
import { getSettings } from "@/features/settings/server/settings";
import { book } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { readBody } from "@/server/platform/network";
import { NotPublicError, type OpenPage } from "@/server/platform/public-web";
import type { articleInput, ArticleReply } from "../shared/lookup";
import { decodePage, readPage } from "./article-page";
import { deadline, trim } from "./service";

/** Everything that describes a page is near its start, so a longer one is read this far. */
const PAGE_BYTES = 2 * 1024 * 1024;
const MAX_PICTURE_SIDE = 5000;
const MAX_HOPS = 5;
/** Pictures the page may ask for: those that recently read articles named. */
const PICTURES_KEPT = 20;

const BY_HAND = "You can fill in the rest by hand.";
const off = () =>
  new AppError(
    "lookup_off",
    409,
    "Library search is off. Turn it on in Settings, or fill in the article by hand.",
  );
const notAddress = () =>
  new AppError(
    "invalid_input",
    400,
    "Paste the web address of an article, such as https://example.com/story.",
  );
const notPublic = () => new AppError("not_public", 400, `That address is not on the public web. ${BY_HAND}`);
const noReply = () =>
  new AppError(
    "article_offline",
    503,
    `That site did not answer. Check the link and your connection. ${BY_HAND}`,
  );
const refused = () =>
  new AppError("article_refused", 502, `That site did not share the article with Essaynauts. ${BY_HAND}`);
const missing = () =>
  new AppError("article_missing", 404, `That site has no page at this address. Check the link. ${BY_HAND}`);
const notPage = () =>
  new AppError("article_unreadable", 415, `That link does not lead to a web page. ${BY_HAND}`);
const nameless = () =>
  new AppError("article_unreadable", 502, `That page does not say what it is. ${BY_HAND}`);
const replaced = () => new AppError("lookup_replaced", 409, "A newer link replaced this one.");
const noPicture = () => new AppError("not_found", 404, "That article has no picture Essaynauts can use.");

interface State {
  /** Stops the page being read now. A newer link, or turning search off, does that. */
  running: AbortController | null;
  pictures: Map<string, string>;
  /** Stops every picture on its way when search is turned off. */
  off: AbortController;
}
const states = new WeakMap<App, State>();
function stateOf(app: App): State {
  let state = states.get(app);
  if (!state) states.set(app, (state = { running: null, pictures: new Map(), off: new AbortController() }));
  return state;
}

/** Stop reading and forget offered pictures, because the reader turned search off. */
export function forgetArticles(app: App): void {
  const state = stateOf(app);
  state.running?.abort();
  state.pictures.clear();
  state.off.abort();
  state.off = new AbortController();
}

function opener(app: App): OpenPage {
  if (!getSettings(app).bookSearch || !app.network.page) throw off();
  return app.network.page;
}

/** Open an address and follow it. Every step goes through the same check as the first. */
async function open(app: App, start: string, accept: string, signal: AbortSignal) {
  const page = opener(app);
  let url = new URL(start);
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    let reply: Response;
    try {
      signal.throwIfAborted();
      reply = await page(url, { accept, signal });
    } catch (error) {
      throw error instanceof NotPublicError ? notPublic() : noReply();
    }
    if (![301, 302, 303, 307, 308].includes(reply.status)) {
      if (reply.ok) return { reply, url };
      void reply.body?.cancel().catch(() => {});
      if (reply.status === 404 || reply.status === 410) throw missing();
      throw reply.status >= 500 ? noReply() : refused();
    }
    void reply.body?.cancel().catch(() => {});
    const next = reply.headers.get("location");
    if (!next || !URL.canParse(next, url)) throw refused();
    url = new URL(next, url);
  }
  throw refused();
}

/** The start of a long page. What comes after is not needed, so it is not waited for. */
async function readStart(reply: Response, limit: number): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = reply.body?.getReader();
  while (reader && size < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  void reader?.cancel().catch(() => {});
  return Buffer.concat(chunks).subarray(0, limit);
}

function inLibrary(app: App, address: string): ArticleReply["inLibrary"] {
  const row = app.db
    .select({ id: book.id, title: book.title, hiddenAt: book.hiddenAt })
    .from(book)
    .where(and(eq(book.ownerId, app.ownerId), inArray(book.url, sameAddresses(address))))
    .get();
  return row ? { id: row.id, title: row.title, hidden: row.hiddenAt !== null } : null;
}

/** Read what the page at a link says about itself. Asked for only when the reader presses the button. */
export async function readArticle(
  app: App,
  { url: typed, again }: z.output<typeof articleInput>,
  left?: AbortSignal,
): Promise<ArticleReply> {
  const asked = cleanAddress(typed);
  if (!asked) throw notAddress();
  const known = again ? null : inLibrary(app, asked);
  if (known) return { inLibrary: known, found: null };
  opener(app);
  const state = stateOf(app);
  state.running?.abort();
  const running = new AbortController();
  state.running = running;
  const signal = AbortSignal.any([running.signal, deadline(app), ...(left ? [left] : [])]);
  try {
    const { reply, url } = await open(app, asked, "text/html,application/xhtml+xml", signal);
    const type = reply.headers.get("content-type") ?? "text/html";
    if (!/^\s*(text\/html|application\/xhtml\+xml)\b/i.test(type)) {
      void reply.body?.cancel().catch(() => {});
      throw notPage();
    }
    const bytes = await readStart(reply, PAGE_BYTES).catch(() => {
      throw noReply();
    });
    if (running.signal.aborted) throw replaced();
    const { picture, ...found } = readPage(decodePage(bytes, type), asked, url.href);
    if (!found.title) throw nameless();
    let id: string | null = null;
    if (picture) {
      id = randomUUID();
      state.pictures.set(id, picture);
      trim(state.pictures, PICTURES_KEPT);
    }
    return { inLibrary: again ? null : inLibrary(app, found.url), found: { ...found, picture: id } };
  } catch (error) {
    if (!running.signal.aborted) throw error;
    // Nothing is shown once search is off, not even what went wrong.
    opener(app);
    throw replaced();
  } finally {
    if (state.running === running) state.running = null;
  }
}

/** The picture that a page just read names for itself, cleaned like any upload. */
export async function articlePicture(app: App, id: string, left?: AbortSignal): Promise<CleanImage> {
  opener(app);
  const { pictures, off: turnedOff } = stateOf(app);
  const address = pictures.get(id);
  if (!address) throw noPicture();
  const signal = AbortSignal.any([turnedOff.signal, deadline(app), ...(left ? [left] : [])]);
  try {
    const { reply } = await open(app, address, "image/webp,image/png,image/jpeg", signal);
    const picture = cleanImage(await readBody(reply, MAX_IMAGE_BYTES, noPicture), MAX_PICTURE_SIDE);
    signal.throwIfAborted();
    return picture;
  } catch {
    // The reader may have turned search off meanwhile.
    opener(app);
    throw noPicture();
  }
}
