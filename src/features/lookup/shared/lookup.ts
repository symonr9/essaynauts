import { z } from "zod";
import { MAX_ADDRESS } from "@/features/library/shared/address";
import { coverCrop } from "@/features/library/shared/cover-crop";
import type { Medium, WorkFacts } from "@/features/library/shared/media";

/** One search result, as Essaynauts keeps it. Nothing else from a reply reaches the page. */
export interface Found {
  key: string;
  title: string;
  authors: string[];
  /** The year the work first appeared, in any edition. */
  year: number | null;
  /** The usual length across editions. */
  pages: number | null;
  coverId: number | null;
  editions: number | null;
  /** Tells apart results with one title when no creator is known, such as the network of a TV show. */
  note?: string | null;
  /** A book already in the library that this result names. */
  inLibrary: { id: string; hidden: boolean } | null;
  /** The library has this title without the year or creator that could tell them apart. */
  isAlike?: boolean;
}

export interface FoundPage {
  total: number;
  results: Found[];
  /** The page to ask for next, or null after the last one. */
  next: number | null;
}

/** One printing of a work. A search may choose a different printing from the reader's. */
export interface FoundEdition {
  isbn: string | null;
  binding: string | null;
  publisher: string | null;
  year: number | null;
  pages: number | null;
  language: string | null;
}

/** What a source knows about one result, asked for only when the reader picks it. */
export interface FoundDetails {
  description: string | null;
  genre: string | null;
  series: string | null;
  seriesPlace: number | null;
  tags: string[];
  edition: FoundEdition;
  /** Who made it, when only the details say. */
  creator?: string | null;
  /** Details that only this medium has. */
  facts?: WorkFacts;
  /** Every cover the source has for the work, the usual one first. */
  covers?: number[];
  /** Names a cover the source offers, so it can be asked for next. */
  picture?: string | null;
  /** Part of the answer did not arrive. */
  partial: boolean;
}

/** What the page of an article or a talk says about itself. */
export interface FoundArticle {
  title: string;
  /** The address to keep. The page may name a better one than the link the reader pasted. */
  url: string;
  year: number | null;
  /** Names the picture the page offers, so it can be asked for next. */
  picture: string | null;
  details: FoundDetails;
}
/** One episode of a podcast in the library, as the show's own feed describes it. */
export interface Episode {
  title: string;
  /** The day it came out, such as 2026-05-04. */
  date: string | null;
  minutes: number | null;
  /** The show notes, in plain paragraphs. */
  notes: string | null;
}
export interface EpisodePage {
  /** The show as Podcast Index names it, when it was found by its title and not by its number. */
  guess: { title: string; host: string | null } | null;
  total: number;
  episodes: Episode[];
  next: number | null;
  /** The feed was too long or too slow to read to its end. */
  isCut: boolean;
}

/** An article already in the library is named without asking its site again. */
export interface ArticleReply {
  inLibrary: { id: string; title: string; hidden: boolean } | null;
  found: FoundArticle | null;
}
export const articleInput = z.strictObject({
  url: z.string().max(MAX_ADDRESS),
  /** What the reader is adding, because the page of a talk is read differently. */
  medium: z.enum(["article", "talk"]).default("article"),
  /** Read the page even though the library has it. */
  again: z.boolean().default(false),
});

/** Two rows of six. */
export const PAGE_RESULTS = 12;
export const MAX_PAGES = 20;
export const WORK_KEY = /^\/works\/OL[1-9]\d{0,11}W$/;
export const SHOW_KEY = /^tvmaze:([1-9]\d{0,9})$/;
/** The number Apple gives a show, which Podcast Index uses too. */
export const PODCAST_KEY = /^podcastindex:([1-9]\d{0,10})$/;
export const ITEM_KEY = /^wikidata:(Q[1-9]\d{0,11})$/;

interface Source {
  name: string;
  /** What the reader can search by. */
  by: string;
  media: readonly Medium[];
  key: RegExp;
  link: (id: string) => string;
}
/** Where details come from. None needs a key or an account. */
const SOURCES: readonly Source[] = [
  {
    name: "Open Library",
    by: "title, author or ISBN",
    media: ["book"],
    key: WORK_KEY,
    link: (key) => `https://openlibrary.org${key}`,
  },
  {
    name: "TVmaze",
    by: "title",
    media: ["show"],
    key: SHOW_KEY,
    link: (id) => `https://www.tvmaze.com/shows/${id}`,
  },
  {
    name: "Podcast Index",
    by: "title or host",
    media: ["talk"],
    key: PODCAST_KEY,
    link: () => "https://podcastindex.org",
  },
  {
    name: "Wikidata",
    by: "title",
    // Some podcasts were added from here before Podcast Index.
    media: ["film", "game", "talk"],
    key: ITEM_KEY,
    link: (id) => `https://www.wikidata.org/wiki/${id}`,
  },
];
/** An article has no source to search. Its own page says what it is. Of talks, only podcasts have a source. */
export type Searched = Exclude<Medium, "article">;
export const isSearched = (kind: Medium): kind is Searched => kind !== "article";
export const sourceFor = (kind: Searched): Source => SOURCES.find(({ media }) => media.includes(kind))!;
const sourceWith = (key: string) => SOURCES.find((source) => source.key.test(key));
/** Whether a result belongs to this medium. */
export const isKeyFor = (key: string, kind: Medium): boolean =>
  SOURCES.some(({ media, key: own }) => media.includes(kind) && own.test(key));

export const lookupKey = z
  .string()
  .refine((key) => sourceWith(key) !== undefined, "Something went wrong with that result. Search again.");
export const coverId = z.int().min(1).max(9_999_999_999);
export const coverFromLookup = z.strictObject({ coverId, crop: coverCrop.optional() });

export interface Credit {
  name: string;
  link: string;
  /** Who wrote the description, when it may only be shared under a licence that asks for a credit. */
  words: { name: string; link: string } | null;
}
/** Who to thank for the details of a work, and where to read more. */
export function creditFor(key: string): Credit | null {
  const source = sourceWith(key);
  if (!source) return null;
  const id = source.key.exec(key)![1] ?? key;
  const link = source.link(id);
  const words =
    source.key === SHOW_KEY
      ? { name: "TVmaze", link }
      : source.key === ITEM_KEY
        ? { name: "Wikipedia", link: `https://www.wikidata.org/wiki/Special:GoToLinkedPage/enwiki/${id}` }
        : null;
  return { name: source.name, link, words };
}
export const SHARE_ALIKE = {
  name: "CC BY-SA 4.0",
  link: "https://creativecommons.org/licenses/by-sa/4.0/",
};
