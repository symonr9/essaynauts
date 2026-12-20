import { z } from "zod";
import type { Status } from "@/features/library/shared/library";
import type { Outline } from "./fauna";
import { MOTIF_KEYS, type MotifKey } from "./motifs";
import type { PlanetRecipe, Stage } from "./planet";
import type { Tier } from "./random";
import type { SpecimenRecipe } from "./specimens";

export const WORLD_VIEWS = [
  { value: "map", label: "Map" },
  { value: "grid", label: "Compact grid" },
  { value: "cards", label: "Relaxed cards" },
  { value: "list", label: "List" },
] as const;
export type WorldView = (typeof WORLD_VIEWS)[number]["value"];
export const WORLD_KINDS = [
  { value: "all", label: "Planets and systems" },
  { value: "planet", label: "Single planets" },
  { value: "system", label: "Systems" },
] as const;
export type WorldKind = (typeof WORLD_KINDS)[number]["value"];
export const WORLD_SORTS = [
  { value: "added", label: "Date added" },
  { value: "title", label: "Title" },
] as const;
export type WorldSort = (typeof WORLD_SORTS)[number]["value"];

export interface Specimen {
  id: string;
  kind: "flora" | "fauna";
  name: string;
  nickname: string;
  tier: Tier;
  foundAt: string;
  book: { id: string; title: string } | null;
  /** Null when this version cannot read the saved design. The name and observations still work. */
  recipe: SpecimenRecipe | null;
}

export interface World {
  bookId: string;
  title: string;
  author: string;
  status: Status;
  series: string | null;
  seriesPlace: number | null;
  /** How many works the edition holds, when it is an anthology. */
  works: number;
  recipe: PlanetRecipe | null;
  influence: MotifKey | null;
  stage: Stage;
  moons: number;
  residents: number;
  previews: Specimen[];
}

export interface WorldPage {
  worlds: World[];
  total: number;
  next: string | null;
}

/** One book's world. It stays null until the reader has revealed it. */
export interface BookWorld {
  world: World | null;
  waiting: number;
}

export interface Slot {
  place: number | null;
  title: string | null;
  /** Null where a volume is missing, or the work sits inside an anthology. */
  bookId: string | null;
  /** The reader hid this volume. Its place is kept and its title is not shown. */
  hidden?: boolean;
  recipe: PlanetRecipe | null;
  influence: MotifKey | null;
  stage: Stage;
}
export interface System {
  series: { name: string; slots: Slot[] } | null;
  contents: { title: string; slots: Slot[] } | null;
}

export const JOURNAL_SORTS = [
  { value: "found", label: "Newest first" },
  { value: "name", label: "Name" },
  { value: "book", label: "Book" },
] as const;
export type JournalSort = (typeof JOURNAL_SORTS)[number]["value"];
export interface JournalPage {
  specimens: Specimen[];
  total: number;
  next: string | null;
}

export interface SpecimenPage extends Specimen {
  revision: number;
  observation: string;
  essay: { id: string; title: string } | null;
  home: { recipe: PlanetRecipe; influence: MotifKey | null; stage: Stage } | null;
  /** What it shares with neighbors the reader has also found. */
  encounters: { text: string; partner: Specimen }[];
}

/** The creature of one essay. Before it is unlocked only its outline may be known. */
export interface EssayCreature {
  outline: Outline;
  found: Specimen | null;
}
export interface EssayWorlds {
  creature: EssayCreature | null;
  worlds: World[];
}

/** Discoveries that still need a design, and any that could not get one. */
export interface Settled {
  left: number;
  unresolved: number;
}

export const observationInput = z.strictObject({
  baseRevision: z.int().positive(),
  nickname: z.string().trim().max(80),
  observation: z.string().max(10_000),
});
export const influenceInput = z.strictObject({ motif: z.enum(MOTIF_KEYS) });

export const shownName = ({ name, nickname }: Pick<Specimen, "name" | "nickname">) => nickname || name;

/** "The Second Tide (Tides, #2)" names its series. The title itself stays as it was written. */
export function readSeries(title: string): { series: string; seriesPlace: number } | null {
  // A title can name two series. The first is the one it is better known by.
  const found = /\(([^();]{1,200}?),? #(\d{1,3}(?:\.\d{1,2})?)(?:;[^()]*)?\)\s*$/.exec(title);
  return found ? { series: found[1]!.trim(), seriesPlace: Number(found[2]) } : null;
}
