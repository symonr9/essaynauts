import type { Found, FoundArticle, FoundDetails } from "@/features/lookup/shared/lookup";
import { MAX_NEW_TAGS, tagKey } from "./library";
import { factsText, type Medium } from "./media";

/** Everything about a new book that a search result can fill in, as text the reader can change. */
export const NO_FACTS = {
  title: "",
  author: "",
  description: "",
  genre: "",
  series: "",
  seriesPlace: "",
  firstYear: "",
  isbn: "",
  binding: "",
  publisher: "",
  year: "",
  pages: "",
  language: "",
};
export type Facts = typeof NO_FACTS;
export type Fact = keyof Facts;
const NAMES = Object.keys(NO_FACTS) as Fact[];

export interface Filled {
  facts: Facts;
  tags: string[];
  /** What a result filled in, to tell it apart from what the reader typed. */
  from: { facts: Partial<Facts>; tags: string[] };
}

const MAX_AUTHOR = 300;
const text = (value: string | number | null) => value?.toString() ?? "";

/** Fill what the reader has not typed. Their own words stay. */
function fill(form: Filled, facts: Partial<Facts>, tags: string[], over: Fact[] = []): Filled {
  const next: Filled = {
    facts: { ...form.facts },
    tags: [...form.tags],
    from: { facts: { ...form.from.facts }, tags: [...form.from.tags] },
  };
  for (const name of NAMES) {
    const value = facts[name];
    // Changed or typed by the reader. A value they emptied counts, so trying again never puts it back.
    const filled = form.from.facts[name];
    const mine = form.facts[name] !== filled && (form.facts[name].trim() !== "" || filled !== undefined);
    if (!value || (mine && !over.includes(name))) continue;
    next.facts[name] = value;
    next.from.facts[name] = value;
  }
  // One that was filled in before is either still there or was taken off.
  const known = new Set([...next.tags, ...form.from.tags].map(tagKey));
  for (const tag of tags) {
    if (known.has(tagKey(tag)) || next.tags.length >= MAX_NEW_TAGS) continue;
    known.add(tagKey(tag));
    next.tags.push(tag);
    next.from.tags.push(tag);
  }
  return next;
}

/** Take away what the last result filled in and the reader left alone. */
export function clear(form: Filled): Filled {
  const facts = { ...form.facts };
  for (const name of NAMES) if (facts[name] === form.from.facts[name]) facts[name] = "";
  const theirs = new Set(form.from.tags.map(tagKey));
  return {
    facts,
    tags: form.tags.filter((tag) => !theirs.has(tagKey(tag))),
    from: { facts: {}, tags: [] },
  };
}

/** Words the reader typed into the title or author, rather than ones a result filled in. */
export const typedOver = ({ facts, from }: Filled): boolean =>
  (["title", "author"] as const).some((name) => facts[name].trim() && facts[name] !== from.facts[name]);

/** Start the form from a result. Its title and author always come along, because they name the book. */
export function fillFrom(form: Filled, found: Found, isbn: string | null): Filled {
  // Whole names only, as many as the field holds.
  let author = "";
  for (const name of found.authors) {
    const more = author ? `${author}, ${name}` : name;
    if (more.length > MAX_AUTHOR) break;
    author = more;
  }
  const next = fill(
    clear(form),
    { title: found.title, author, firstYear: text(found.year), isbn: isbn ?? "", pages: text(found.pages) },
    [],
    ["title", "author"],
  );
  // A result without an author must not leave the last book's author behind.
  return author ? next : { ...next, facts: { ...next.facts, author: "" } };
}

/** Details of one medium, filled the same way. The reader's own words stay. */
export interface FilledSpecial {
  special: Record<string, string>;
  specialFrom: Record<string, string>;
}
export function clearSpecial({ special, specialFrom }: FilledSpecial): FilledSpecial {
  const mine = Object.entries(special).filter(([name, value]) => value !== specialFrom[name]);
  return { special: Object.fromEntries(mine), specialFrom: {} };
}
export function fillSpecial(form: FilledSpecial, medium: Medium, details: FoundDetails): FilledSpecial {
  const special = { ...form.special };
  const specialFrom = { ...form.specialFrom };
  for (const [name, value] of Object.entries(factsText(medium, details.facts ?? {}))) {
    const typed = special[name] ?? "";
    // A value the reader changed or emptied is theirs.
    if (!value || typed !== (specialFrom[name] ?? "")) continue;
    special[name] = value;
    specialFrom[name] = value;
  }
  return { special, specialFrom };
}

/** Fill the form from an article's page. Unlike a chosen result, a link does not replace a title the reader typed. */
export function fillArticle(form: Filled, { title, year, details }: FoundArticle): Filled {
  return fillDetails(fill(clear(form), { title, firstYear: text(year) }, []), details);
}

/** Add what arrived after the result was picked. */
export function fillDetails(form: Filled, details: FoundDetails): Filled {
  const { edition } = details;
  const facts: Partial<Facts> = {
    description: text(details.description),
    genre: text(details.genre),
    series: text(details.series),
    seriesPlace: text(details.seriesPlace),
    binding: text(edition.binding),
    publisher: text(edition.publisher),
    year: text(edition.year),
    pages: text(edition.pages),
    language: text(edition.language),
  };
  if (details.creator) facts.author = details.creator;
  // A place belongs to its series. The reader's own series does not take this one's.
  const own = form.facts.series.trim();
  if (own && own !== form.from.facts.series && own !== details.series) facts.seriesPlace = "";
  // An ISBN the reader searched for is the one they hold.
  if (!form.facts.isbn) facts.isbn = text(edition.isbn);
  return fill(form, facts, details.tags);
}
