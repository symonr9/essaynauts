import { z } from "zod";
import type { Medium } from "@/features/library/shared/media";
import type { BookSummary, Status } from "@/features/library/shared/library";
import type { IconName } from "@/ui/icon";
import { MOTIF_KEYS, type MotifKey } from "./motifs";
import { planetRecipe, type PlanetRecipe, type Stage } from "./planet";
import type { Tier } from "./random";
import type { SpecimenRecipe } from "./specimens";
import { tuning } from "./tuning";
import type { Wonder } from "./wonders";

export const WORLD_VIEWS = [
  { value: "map", label: "Map", icon: "map" },
  { value: "grid", label: "Compact grid", icon: "grid" },
  { value: "cards", label: "Relaxed cards", icon: "cards" },
  { value: "list", label: "List", icon: "rows" },
] as const satisfies readonly { value: string; label: string; icon: IconName }[];
export type WorldView = (typeof WORLD_VIEWS)[number]["value"];
export const WORLD_KINDS = [
  { value: "all", label: "Any type" },
  { value: "planet", label: "Single planets" },
  { value: "system", label: "Systems" },
] as const;
export type WorldKind = (typeof WORLD_KINDS)[number]["value"];

/** What a discovery is called until its design is ready. */
export const FORMING_NAME = { flora: "Forming Flora", fauna: "Forming Fauna" } as const;
export interface Specimen {
  id: string;
  kind: "flora" | "fauna";
  name: string;
  nickname: string;
  tier: Tier;
  foundAt: string;
  /** Null when it belongs to no book, or to one the reader hid. */
  book: { id: string; title: string } | null;
  /** Its book is hidden, so the book is not named. */
  inHidden?: boolean;
  /** A model is making its design. The recipe only gives its silhouette. */
  isForming?: boolean;
  /** Null when this version cannot read the saved design. The name and observations still work. */
  recipe: SpecimenRecipe | null;
}

export interface World {
  bookId: string;
  medium: Medium;
  title: string;
  author: string;
  status: Status;
  series: string | null;
  seriesPlace: number | null;
  /** How many works the edition holds, when it is an anthology. */
  works: number;
  recipe: PlanetRecipe | null;
  /** A model is making its design. The recipe only gives its silhouette. */
  isForming?: boolean;
  influence: MotifKey | null;
  stage: Stage;
  moons: number;
  residents: number;
  previews: Specimen[];
}

/** A book beside its world. A world the reader has not revealed yet is null. */
export interface WorldBook extends BookSummary {
  world: World | null;
}
export interface WorldBookPage {
  books: WorldBook[];
  total: number;
  next: string | null;
}

/** What a model named for a book, as one line of words. */
export interface WorldResearch {
  research: string | null;
}

/** One book's world. It stays null until the reader has revealed it. */
export interface BookWorld {
  world: World | null;
  waiting: number;
  /** A model designs new planets, so the reader can ask for one. */
  isDynamic: boolean;
}

export interface Slot {
  place: number | null;
  title: string | null;
  /** Null where a volume is missing, or the work sits inside an anthology. */
  bookId: string | null;
  /** The reader hid this volume. Its place is kept and its title is not shown. */
  hidden?: boolean;
  recipe: PlanetRecipe | null;
  isForming?: boolean;
  influence: MotifKey | null;
  stage: Stage;
}
export interface System {
  series: { name: string; slots: Slot[] } | null;
  contents: { title: string; slots: Slot[] } | null;
}

export const JOURNAL_SORTS = [
  { value: "found", label: "Date found" },
  { value: "name", label: "Name" },
  { value: "book", label: "Source" },
] as const;
export type JournalSort = (typeof JOURNAL_SORTS)[number]["value"];
export const JOURNAL_KINDS = [
  { value: "fauna", label: "Fauna only" },
  { value: "flora", label: "Flora only" },
  { value: "wonders", label: "Artifacts and events" },
  { value: "both", label: "Everything" },
] as const;
export type JournalKind = (typeof JOURNAL_KINDS)[number]["value"];
/** What the reader narrowed the Field Journal to, and its order. */
export interface JournalFilter {
  search: string;
  kind: Exclude<JournalKind, "both"> | null;
  /** A book's ID, or "none" for creatures that belong to no book. */
  bookId: string | null;
  /** Found at or after the first moment, and before the second. */
  since: string | null;
  until: string | null;
  tier: Tier | null;
  /** Only finds without an observation. */
  unwritten: boolean;
  favorite: boolean;
  sort: JournalSort;
  down?: boolean;
}
export const JOURNAL_VIEWS = [
  { value: "journal", label: "Journal" },
  { value: "grid", label: "Grid" },
  { value: "list", label: "List" },
] as const;
export type JournalView = (typeof JOURNAL_VIEWS)[number]["value"];
/** How much of an observation a list shows. The entry's own page has all of it. */
export const OBSERVATION_EXCERPT = 280;
/** What the reader has done with a find in the Field Journal. */
export interface Kept {
  isFavorite: boolean;
  /** The reader has not opened it yet. */
  isNew: boolean;
}
export interface JournalEntry extends Specimen, Kept {
  /** The start of the reader's observation, at most OBSERVATION_EXCERPT characters and one more to show it goes on. */
  observation: string;
}
/** A draft whose creature has not taken shape. */
export interface WaitingFauna {
  essay: { id: string; title: string };
}
/** Who lives on one world, a page at a time. */
export interface JournalPage {
  specimens: JournalEntry[];
  total: number;
  next: string | null;
}
/** How many finds fill one side of a spread. */
export const LEAF = 6;
/** Two facing pages of the Field Journal. Artifacts and events have spreads of their own, after the others. */
export interface JournalSpread {
  page: number;
  /** At least 1, so an empty journal has a page to say so on. */
  pages: number;
  fauna: JournalEntry[];
  flora: JournalEntry[];
  wonders: Wonder[];
  /** Matches of every kind, also of those that were not asked for, so an empty page can say where they are. */
  totals: { fauna: number; flora: number; wonders: number };
  /** Only on the first page of an unfiltered journal that includes Fauna. */
  waiting: WaitingFauna[];
}
/** The IDs of the Flora and Fauna on each spread, in the order they are read. */
export interface JournalOrder {
  pages: string[][];
}
export const KIND_LABEL: Record<Specimen["kind"], string> = { flora: "Flora", fauna: "Fauna" };
export const favoriteInput = z.strictObject({ favorite: z.boolean() });
export const seenInput = z.strictObject({ ids: z.array(z.string().max(100)).max(2 * LEAF) });

export interface SpecimenPage extends Specimen, Kept {
  revision: number;
  observation: string;
  essay: { id: string; title: string } | null;
  /** A model can make a new design for it. */
  canDesign: boolean;
  /** The words of its essay that it came from, strongest first. Gone when the essay is. */
  keywords: string[];
  home: { recipe: PlanetRecipe; influence: MotifKey | null; stage: Stage } | null;
  /** What it shares with neighbors the reader has also found. */
  encounters: { text: string; partner: Specimen }[];
}

/** The creature of one essay. It has no shape at all until the writer unlocks it. */
export interface EssayCreature {
  found: Specimen | null;
  /** A model can make a new design for it. */
  canDesign: boolean;
}
/** What an essay's card shows. Books the reader hid are left out. */
export interface EssayArt {
  books: { id: string; title: string; medium: Medium; cover: string | null; world: World | null }[];
  /** How many more books it has than the card shows. */
  more: number;
  creature: Pick<EssayCreature, "found"> | null;
}
export interface EssayWorlds {
  creature: EssayCreature | null;
  /** The celestial event found by completing it. */
  event: Wonder | null;
  worlds: World[];
}

/** Discoveries that still need a design, and any that could not get one. */
export interface Settled {
  left: number;
  unresolved: number;
  /** Something now waits for a model, so the line has work. */
  isForming?: boolean;
}

/** Why no design is being made while some wait. */
export interface DesignHold {
  why: "paused" | "limit" | "busy" | "failed";
  message: string;
  /** When to look again. Null waits for the reader. */
  until: string | null;
}
export interface DesignLine {
  waiting: number;
  /** Requests in the last hour, and the most there may be. */
  sent: number;
  hourly: number | null;
  hold: DesignHold | null;
  /** The discovery or planet that was just finished. */
  made: string | null;
}
export const presetInput = z.strictObject({ preset: z.boolean() });

export const observationInput = z.strictObject({
  baseRevision: z.int().positive(),
  nickname: z.string().trim().max(80),
  observation: z.string().max(10_000),
});
export const influenceInput = z.strictObject({ motif: z.enum(MOTIF_KEYS) });
/** Ask for another look at a world: one made from its book, or one from anywhere. Nothing is saved. */
export const draftInput = z.strictObject({ mode: z.enum(["book", "any"]), tuning: tuning.optional() });
export type DraftInput = z.infer<typeof draftInput>;
export const redesignInput = z.strictObject({ recipe: planetRecipe });

export const bookName = ({ book, inHidden }: Pick<Specimen, "book" | "inHidden">) =>
  book?.title ?? (inHidden ? "A hidden work" : "No source");

export const shownName = ({ name, nickname }: Pick<Specimen, "name" | "nickname">) => nickname || name;

/** "The Second Tide (Tides, #2)" names its series. The title itself stays as it was written. */
export function readSeries(title: string): { series: string; seriesPlace: number } | null {
  // A title can name two series. The first is the one it is better known by.
  const found = /\(([^();]{1,200}?),? #(\d{1,3}(?:\.\d{1,2})?)(?:;[^()]*)?\)\s*$/.exec(title);
  return found ? { series: found[1]!.trim(), seriesPlace: Number(found[2]) } : null;
}
