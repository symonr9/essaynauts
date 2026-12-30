import type { BookSummary } from "@/features/library/shared/library";
import type { MotifKey } from "@/features/worlds/shared/motifs";
import type { PlanetRecipe, Stage } from "@/features/worlds/shared/planet";
import type { Specimen } from "@/features/worlds/shared/worlds";

/** Weeks of activity Home shows. The last one is the current week. */
export const ACTIVITY_WEEKS = 8;
export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Enough to draw a small Globe. The title is shown whether or not the picture can be drawn. */
export interface HomeWorld {
  bookId: string;
  title: string;
  recipe: PlanetRecipe | null;
  isForming?: boolean;
  influence: MotifKey | null;
  stage: Stage;
  moons: number;
}

/** The essay to continue. Holds its title and length, never its text. */
export interface HomeEssay {
  id: string;
  title: string;
  wordCount: number;
  modifiedAt: string;
  world: HomeWorld | null;
}

/** Something the reader is in the middle of. */
export type HomeReading = Pick<
  BookSummary,
  "id" | "title" | "author" | "medium" | "form" | "cover" | "coverCrop"
>;

export interface HomeWeek {
  /** The moment the week began, as the page asked for it. */
  start: string;
  notes: number;
  essays: number;
}

/** Everything Home shows, from one request. */
export interface HomeSummary {
  counts: { books: number; notes: number; essays: number; fauna: number };
  latest: HomeEssay | null;
  /** The works in progress that changed last, and how many there are in all. */
  reading: { total: number; books: HomeReading[] };
  worlds: HomeWorld[];
  journal: {
    fauna: number;
    /** Fauna reserved by active essays and not yet found. */
    waiting: number;
    newest: Specimen | null;
  };
  weeks: HomeWeek[];
}

/** The start of the week that began 7 weeks before this one, on the reader's own calendar. Weeks start on Monday. */
export function firstWeek(now: Date): Date {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - (ACTIVITY_WEEKS - 1) * 7);
  return start;
}

/**
 * The nine Mondays that begin and end the eight weeks, each at midnight on the reader's calendar. Stepping by the
 * calendar rather than by seven days of milliseconds keeps a week whole across a clock change.
 */
export function weekBounds(now: Date): Date[] {
  const start = firstWeek(now);
  return Array.from({ length: ACTIVITY_WEEKS + 1 }, (_, index) => {
    const bound = new Date(start);
    bound.setDate(start.getDate() + index * 7);
    return bound;
  });
}
