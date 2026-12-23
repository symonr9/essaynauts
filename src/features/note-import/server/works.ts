import "server-only";
import { eq } from "drizzle-orm";
import { isbnKey } from "@/features/library/server/work-keys";
import type { Medium } from "@/features/library/shared/media";
import { readSeries } from "@/features/worlds/shared/worlds";
import type { Db } from "@/server/db/library";
import { book, edition } from "@/server/db/schema";
import type { App } from "@/server/platform/app";
import type { WorkRef } from "../shared/fields";
import { splitBy } from "../shared/read";

export interface Known {
  id: string;
  title: string;
  author: string;
  medium: Medium;
  firstYear: number | null;
  hidden: boolean;
}

export interface Match {
  match: "exact" | "title" | "several" | "none";
  bookId: string | null;
  candidates: string[];
}

const MAX_CANDIDATES = 8;

/** "Dune (Dune, #1)" and "Dune" are one title. Goodreads writes the series into it. */
const titleKeys = (title: string) => {
  const whole = titleKey(title);
  return readSeries(title) ? [whole, titleKey(title.slice(0, title.lastIndexOf("(")))] : [whole];
};

/** Everything needed to recognize a work, read once for a whole import. */
export class WorkIndex {
  readonly books = new Map<string, Known>();
  private readonly titles = new Map<string, Known[]>();
  private readonly isbns = new Map<string, Set<string>>();

  /** Works that this import added are left out, so they never make an earlier answer look wrong. */
  constructor(app: App, db: Db, ignored: ReadonlySet<string> = new Set()) {
    for (const row of db.select().from(book).where(eq(book.ownerId, app.ownerId)).all()) {
      const known = { ...row, hidden: row.hiddenAt !== null };
      this.books.set(row.id, known);
      if (ignored.has(row.id)) continue;
      for (const key of titleKeys(row.title)) {
        const same = this.titles.get(key);
        if (same) same.push(known);
        else this.titles.set(key, [known]);
      }
    }
    for (const row of db.select().from(edition).where(eq(edition.ownerId, app.ownerId)).all()) {
      if (!row.isbn || ignored.has(row.bookId)) continue;
      const key = isbnKey(row.isbn);
      this.isbns.set(key, (this.isbns.get(key) ?? new Set()).add(row.bookId));
    }
  }

  private titled(name: string, medium: Medium | null): Known[] {
    return (this.titles.get(titleKey(name)) ?? []).filter((one) => !medium || one.medium === medium);
  }

  /** Attach only what is certain. Anything else becomes a question with its candidates. */
  match(ref: WorkRef): Match {
    const attached = (known: Known, how: "exact" | "title"): Match => ({
      match: how,
      bookId: known.id,
      candidates: [],
    });
    const ask = (found: Known[]): Match => ({
      match: found.length ? "several" : "none",
      bookId: null,
      candidates: found.slice(0, MAX_CANDIDATES).map(({ id }) => id),
    });
    if (ref.isbn) {
      const found = [...(this.isbns.get(isbnKey(ref.isbn)) ?? [])].map((id) => this.books.get(id)!);
      const [only] = found;
      const agrees =
        only && (!ref.name || this.titled(ref.name, ref.medium).includes(only) || isLonger(only, ref.name));
      if (agrees && found.length === 1 && (!ref.medium || only.medium === ref.medium)) {
        return attached(only, "exact");
      }
      // An ISBN that belongs to something else is a mistake somewhere, so nothing is certain.
      if (found.length) return ask([...new Set([...found, ...this.titled(ref.name, ref.medium)])]);
    }
    if (!ref.name) return ask([]);
    const whole = this.byTitle(ref.name, ref.author, ref);
    if (whole.match !== "none" || ref.author) return whole;
    const parts = splitBy(ref.name);
    return parts ? this.byTitle(parts.title, parts.author, ref) : whole;
  }

  private byTitle(title: string, author: string, { medium, year }: WorkRef): Match {
    let found = this.titled(title, medium);
    const ask = (): Match => ({
      match: found.length ? "several" : "none",
      bookId: null,
      candidates: found.slice(0, MAX_CANDIDATES).map(({ id }) => id),
    });
    if (author) {
      const key = titleKey(author);
      const same = found.filter((one) => titleKey(one.author) === key);
      if (!same.length) return ask();
      found = same;
    }
    // A year tells a remake from the first film.
    if (year) {
      const dated = found.filter((one) => one.firstYear === year);
      if (dated.length) found = dated;
      else if (found.some((one) => one.firstYear)) return ask();
    }
    return found.length === 1
      ? { match: author ? "exact" : "title", bookId: found[0]!.id, candidates: [] }
      : ask();
  }

  /** Titles that are close to this one, to offer as choices. They are never attached. */
  near(ref: WorkRef): string[] {
    const names = [ref.name, splitBy(ref.name)?.title ?? ""].map(titleKey).filter((name) => name.length > 3);
    const found: { id: string; distance: number }[] = [];
    if (!names.length) return [];
    for (const [title, books] of this.titles) {
      const distance = Math.min(
        ...names.map((name) =>
          title.startsWith(`${name}:`) || title.startsWith(`${name} `) || name.startsWith(`${title}:`)
            ? 1
            : within(name, title, name.length > 8 ? 2 : 1),
        ),
      );
      if (distance === Infinity) continue;
      for (const one of books) {
        if (!ref.medium || one.medium === ref.medium) found.push({ id: one.id, distance });
      }
    }
    found.sort((a, b) => a.distance - b.distance);
    return [...new Set(found.map(({ id }) => id))].slice(0, MAX_CANDIDATES);
  }
}

/** The library may hold the subtitle that the file leaves out. */
const isLonger = (known: Known, name: string) => {
  const [title, start] = [titleKey(known.title), titleKey(name)];
  return title.startsWith(start) && !/^[\p{L}\p{N}]/u.test(title.slice(start.length));
};

/** How many letters differ, when that is no more than `most`. */
function within(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return Infinity;
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      next.push(cost);
      least = Math.min(least, cost);
    }
    if (least > most) return Infinity;
    row = next;
  }
  return row[b.length]! <= most ? row[b.length]! : Infinity;
}

/** Notes that name a work the same way share one question. */
export function refKey(ref: WorkRef): string {
  let key = keys.get(ref);
  if (key === undefined) {
    const { medium, name, author, isbn, year } = ref;
    key = JSON.stringify([
      medium,
      `${titleKey(name)}|${titleKey(author)}`,
      isbn ? isbnKey(isbn) : null,
      year,
    ]);
    keys.set(ref, key);
  }
  return key;
}
/** Thousands of Notes can share one work, and folding its name each time would add up. */
const keys = new WeakMap<WorkRef, string>();

/**
 * Names that differ only in case, accents or spacing. Accents go from alphabets where readers often leave them out. In
 * other scripts a mark makes another letter, as in ハス and バス, so it stays.
 */
export const titleKey = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/([\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}])\p{M}+/gu, "$1")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
