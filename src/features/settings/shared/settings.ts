import { z } from "zod";
import { imageSearch } from "@/features/library/shared/cover-search";
import { MOST_CAPACITY, MOST_PER_FIND, PACES, type Pace } from "@/features/worlds/shared/growth";
import { tuning, type Tuning } from "@/features/worlds/shared/tuning";

export const THEMES = ["night", "day"] as const;
export const MOTIONS = ["system", "reduced", "paused"] as const;

/** Plain ASCII with no spaces or brackets, so it can sit inside a request header unchanged. */
const CONTACT = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
export const lookupContact = z
  .string()
  .trim()
  .max(254)
  .refine((value) => !value || CONTACT.test(value), "Enter an email address, like name@example.com.")
  .transform((value) => value || null);

export const settingsChange = z.strictObject({
  theme: z.enum(THEMES).optional(),
  motion: z.enum(MOTIONS).optional(),
  completionMinimum: z.int().min(0).max(100_000).optional(),
  welcomed: z.literal(true).optional(),
  railCollapsed: z.boolean().optional(),
  sidebarStartsOpen: z.boolean().optional(),
  bookSearch: z.boolean().optional(),
  lookupContact: lookupContact.optional(),
  imageSearch: imageSearch.optional(),
  quoteCovers: z.boolean().optional(),
  noteCovers: z.boolean().optional(),
  autoSources: z.boolean().optional(),
  worlds: tuning.optional(),
  worksPerPlanet: z.int().min(1).max(MOST_PER_FIND).optional(),
  notesPerPlant: z.int().min(1).max(MOST_PER_FIND).optional(),
  planetCapacity: z.int().min(1).max(MOST_CAPACITY).optional(),
  planetLife: z.enum(PACES).optional(),
  evolves: z.boolean().optional(),
});
export type SettingsChange = z.infer<typeof settingsChange>;

export interface Settings {
  theme: (typeof THEMES)[number];
  motion: (typeof MOTIONS)[number];
  /** As the reader entered it. Use effectiveMinimum for decisions. */
  completionMinimum: number;
  welcomed: boolean;
  /** Whether the navigation rail shows only its icons. */
  railCollapsed: boolean;
  /** Whether a new essay opens with the writing sidebar shown. */
  sidebarStartsOpen: boolean;
  /** Whether adding a book can search Open Library. */
  bookSearch: boolean;
  /** Sent to Open Library with each request when set. */
  lookupContact: string | null;
  /** Where the reader looks for covers: a search engine's name or an address with %s in it. */
  imageSearch: string;
  /** Whether a Quote, and any other Note, shows the cover of its work. */
  quoteCovers: boolean;
  noteCovers: boolean;
  /** Whether the writing sidebar looks for sources by itself, once the search model is here. */
  autoSources: boolean;
  /** How new planets, Flora and Fauna are made. */
  worlds: Tuning;
  /** How many works bring the next planet, how many Notes grow a plant and how many finds a planet holds. */
  worksPerPlanet: number;
  notesPerPlant: number;
  planetCapacity: number;
  /** How often things happen on planets, and whether Fauna may evolve. */
  planetLife: Pace;
  evolves: boolean;
}

export const DEFAULT_MINIMUM = 500;
export const LOWEST_MINIMUM = 100;
export const effectiveMinimum = (setting: number) => Math.max(LOWEST_MINIMUM, setting);
