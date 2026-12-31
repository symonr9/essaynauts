import { z } from "zod";
import type { Medium } from "@/features/library/shared/media";
import type { IconName } from "@/ui/icon";
import { MOST_CAPACITY, type Youth } from "./growth";
import type { MotifKey } from "./motifs";
import type { MarkMade } from "./marks";
import type { PlanetRecipe, Stage } from "./planet";
import type { Settlers } from "./settlers";
import type { Picture } from "./specimens";
import type { Specimen } from "./worlds";
import type { Wonder } from "./wonders";

export const PLANET_VIEWS = [
  { value: "grid", label: "Grid", icon: "grid" },
  { value: "map", label: "Map", icon: "map" },
] as const satisfies readonly { value: string; label: string; icon: IconName }[];
export type PlanetView = (typeof PLANET_VIEWS)[number]["value"];
export const PLANET_SORTS = [
  { value: "found", label: "Date found" },
  { value: "name", label: "Name" },
  { value: "residents", label: "Residents" },
  { value: "match", label: "Best match" },
] as const;
export type PlanetSort = (typeof PLANET_SORTS)[number]["value"];

/** What a planet is called until its design is ready. */
export const FORMING_PLANET = "Forming planet";

export interface Planet {
  id: string;
  /** What it is called now: the reader's name for it, its own, or the title of its work. */
  name: string;
  nickname: string;
  isFavorite: boolean;
  /** The reader has not seen it yet. */
  isNew: boolean;
  recipe: PlanetRecipe | null;
  /** A model is making its design. The recipe only gives its silhouette. */
  isForming?: boolean;
  influence: MotifKey | null;
  stage: Stage;
  moons: number;
  /** What events left on its face. */
  marks: MarkMade[];
  residents: number;
  /** Who shows on the planet itself. */
  settlers: Settlers;
}
/** A resident as a small picture. */
export interface Preview {
  id: string;
  name: string;
  picture: Picture | null;
  isForming?: boolean;
}
export interface PlanetCard extends Planet {
  /** The first work that led to it and how many more there are. Null when the reader hid them all. */
  from: { title: string; more: number } | null;
  previews: Preview[];
}
/** What the reader narrowed the planets to, and their order. */
export interface PlanetFilter {
  search: string;
  favorite: boolean;
  /** Only planets with room for this many more finds. */
  room: number;
  sort: PlanetSort;
  down?: boolean;
  /** Finds that look for a planet, so the best ones come first. */
  finds: string[];
}
export interface PlanetPage {
  planets: PlanetCard[];
  total: number;
  next: string | null;
  capacity: number;
  /** How many more works bring the next planet, and how many each takes. */
  until: { left: number; every: number };
}

export interface PlanetDetails {
  planet: Planet;
  /** The works that led to it. */
  sources: { id: string; title: string; medium: Medium }[];
  /** Works that led to it and are hidden now, so they are not named. */
  hidden: number;
  capacity: number;
  foundAt: string;
  /** A model designs new planets, so the reader can ask for one. */
  isDynamic: boolean;
}

/** A plant on its way. It has no name until it is full grown. */
export interface Growing {
  id: string;
  /** Null for the Notes about no work. */
  work: { id: string; title: string } | null;
  /** Its work is hidden, so the work is not named. */
  inHidden?: boolean;
  notes: number;
  goal: number;
  youth: Youth;
  picture: Picture | null;
}

/** What a work has led to. */
export interface Related {
  planets: Planet[];
  growing: Growing | null;
  flora: Specimen[];
  /** All the Flora there is. The panel shows the newest. */
  total: number;
  wonders: Wonder[];
  /** Works until the next planet, while this one has led to none and counts toward it. */
  left: number | null;
}

/** What a saved work or Note brought, so any page can say so. */
export interface Earned {
  /** New planets. */
  planets: string[];
  /** Works until the next planet. Null when no work was added. */
  left: number | null;
  /** The plant that one Note fed. */
  plant: { id: string; notes: number; goal: number; isGrown: boolean } | null;
  /** Many were saved at once, so one summary stands for all of them. */
  many: { works: number; notes: number; plants: string[]; seeds: number } | null;
}
/** Finds that nobody has looked at, for the numbers in the sidebar. */
export interface News {
  planets: number;
  finds: number;
}

/** The most finds that move in one go. */
export const MOST_MOVES = 100;
const id = z.string().min(1).max(100);
export const placeInput = z.strictObject({
  moves: z
    .array(
      z.strictObject({
        id,
        /** Null takes it off its planet. */
        to: id.nullable(),
        /** Where it has to be now. Undo sends it, so it never moves something that has moved since. */
        from: id.nullable().optional(),
        placedAt: z.iso.datetime().nullable().optional(),
        /** How many lived where it goes back to. Undo sends it, for a planet that was over the limit. */
        held: z.int().min(0).max(1_000_000).optional(),
      }),
    )
    .min(1)
    .max(MOST_MOVES + MOST_CAPACITY)
    .refine((moves) => new Set(moves.map((move) => move.id)).size === moves.length),
});
export type Move = z.output<typeof placeInput>["moves"][number];
export interface Placed {
  /** The moves that put everything back. */
  undo: Move[];
}
export interface Suggestions {
  moves: { find: Specimen; planetId: string }[];
  /** Every planet that is suggested or could be. */
  planets: { id: string; name: string; room: number }[];
  /** Finds without a planet that are not in the list, because it is full or no planet has room. */
  left: number;
}
export const planetChange = z.strictObject({
  nickname: z.string().trim().max(80).optional(),
  favorite: z.boolean().optional(),
});
export const planetsSeen = z.strictObject({ ids: z.array(id).max(100) });
