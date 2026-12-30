import "server-only";
import type { ProfileName } from "./profile";
import packageJson from "../../../package.json";
import { report } from "./diagnostics";
import { NotPublicError, openPublicPage, type OpenPage } from "./public-web";

/** Where outside lookups go. A null address turns that lookup off without any request. */
export interface Network {
  fetch: typeof fetch;
  /** The Open Library site, for searches. */
  search: string | null;
  /** The Open Library cover service. */
  covers: string | null;
  /** TVmaze, for TV shows. */
  shows: string | null;
  /** Podcast Index, for podcasts. */
  podcasts: string | null;
  /** Wikidata, for movies and games. */
  items: string | null;
  /** The English Wikipedia, for what a movie or game is about. */
  articles: string | null;
  /** One page anywhere on the public web, for the link of an article or the feed of a podcast. Every other lookup has its own exact hosts. */
  page: OpenPage | null;
  /** The Hugging Face site, for the search model the reader chooses to download. */
  models: string | null;
  /** The Claude API, for answers the reader turns on with their own key. */
  claude: string | null;
  /** Ollama on this computer, for answers the reader turns on. */
  ollama: string | null;
  /** Ollama's own servers, for answers the reader turns on with their own key. */
  ollamaCloud: string | null;
  /** The shortest time between two searches, in milliseconds. */
  spacing: number;
  /** How long one request may take, redirects included, in milliseconds. */
  deadline?: number;
}

export const OPEN_LIBRARY: Pick<Network, "search" | "covers" | "spacing"> = {
  search: "https://openlibrary.org",
  covers: "https://covers.openlibrary.org",
  spacing: 1000,
};

const OTHER_MEDIA = {
  shows: "https://api.tvmaze.com",
  podcasts: "https://api.podcastindex.org",
  items: "https://www.wikidata.org",
  articles: "https://en.wikipedia.org",
};

const PAGE = { page: openPublicPage(`Essaynauts/${packageJson.version}`) };

const ANSWERS = {
  models: "https://huggingface.co",
  claude: "https://api.anthropic.com",
  ollama: "http://127.0.0.1:11434",
  ollamaCloud: "https://ollama.com",
};

/** Read at most limit bytes of the decoded body. A larger reply is refused, whatever it claims to be. */
export async function readBody(reply: Response, limit: number, tooLarge: () => Error): Promise<Buffer> {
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
      throw tooLarge();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/**
 * Real lookups for every profile but the test one. A test profile reaches only the local stand-in named by
 * ESSAYNAUTS_TEST_LOOKUP_URL, and nothing at all without it. Other profiles ignore that variable.
 */
export function networkFor(profile: ProfileName, env: Record<string, string | undefined>): Network {
  const fetcher: typeof fetch = (...args) => fetch(...args);
  const local = env.ESSAYNAUTS_TEST_LOOKUP_URL;
  if (profile !== "test") {
    if (local) report({ event: "lookup_override_ignored" });
    return { fetch: fetcher, ...OPEN_LIBRARY, ...OTHER_MEDIA, ...PAGE, ...ANSWERS };
  }
  const origin = local && /^http:\/\/127\.0\.0\.1:\d+$/.test(local) ? local : null;
  return {
    fetch: fetcher,
    search: origin,
    covers: origin,
    shows: origin,
    podcasts: origin,
    items: origin,
    articles: origin,
    page:
      origin === null
        ? null
        : async (url, { accept, signal }) => {
            if (url.origin !== origin) throw new NotPublicError("not the stand-in");
            return fetcher(url.href, { headers: { accept }, redirect: "manual", signal });
          },
    models: origin,
    claude: origin,
    ollama: origin,
    ollamaCloud: origin,
    spacing: 0,
  };
}
