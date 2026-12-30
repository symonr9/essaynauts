import { z } from "zod";

/** What a work is. Everything a reader sees that depends on it comes from this file. */
export const MEDIA = ["book", "film", "show", "game", "article", "talk"] as const;
export type Medium = (typeof MEDIA)[number];
export const medium = z.enum(MEDIA);

/** A work that one page on the web is about. It keeps that address, and the page can fill in its details. */
export type Paged = "article" | "talk";
export const hasPage = (kind: Medium): kind is Paged => kind === "article" || kind === "talk";

export type StatusWords = Record<"unread" | "reading" | "finished" | "stopped", string>;
interface PlaceWords {
  label: string;
  hint?: string;
}
interface Words {
  label: string;
  /** Inside a sentence, such as "this movie". */
  noun: string;
  plural: string;
  creator: string;
  firstYear: string;
  status: StatusWords;
  times: string;
  timesHint: string;
  /** The tab and heading for the reader's own time with it. */
  own: string;
  version: string;
  versions: string;
  chapter: PlaceWords;
  page: PlaceWords;
  /** Goes after the title when the reader looks for a cover on the web. */
  coverSearch: string;
}

const NOT_STARTED = "Not started";
const SET_ASIDE = "Set aside";
const WORDS: Record<Medium, Words> = {
  book: {
    label: "Book",
    noun: "book",
    plural: "books",
    creator: "Author",
    firstYear: "First published",
    status: { unread: NOT_STARTED, reading: "Reading", finished: "Finished", stopped: SET_ASIDE },
    times: "Times read",
    timesHint: "We count it when you mark it finished.",
    own: "Your reading",
    version: "edition",
    versions: "Editions",
    chapter: { label: "Chapter", hint: "A number or a name." },
    page: { label: "Page", hint: "For example 17 or 17-19." },
    coverSearch: "book cover",
  },
  film: {
    label: "Movie",
    noun: "movie",
    plural: "movies",
    creator: "Director",
    firstYear: "Released",
    status: { unread: NOT_STARTED, reading: "Watching", finished: "Watched", stopped: SET_ASIDE },
    times: "Times watched",
    timesHint: "We count it when you mark it watched.",
    own: "Your progress",
    version: "version",
    versions: "Versions",
    chapter: { label: "Scene" },
    page: { label: "Time", hint: "For example 1:02:33." },
    coverSearch: "movie poster",
  },
  show: {
    label: "TV show",
    noun: "TV show",
    plural: "TV shows",
    creator: "Creator",
    firstYear: "First aired",
    status: { unread: NOT_STARTED, reading: "Watching", finished: "Finished", stopped: SET_ASIDE },
    times: "Times watched",
    timesHint: "We count the first time for you. New seasons don’t count.",
    own: "Your progress",
    version: "version",
    versions: "Versions",
    chapter: { label: "Season and episode", hint: "For example S2E5." },
    page: { label: "Time", hint: "For example 12:40." },
    coverSearch: "TV poster",
  },
  game: {
    label: "Game",
    noun: "game",
    plural: "games",
    creator: "Developer",
    firstYear: "Released",
    status: { unread: NOT_STARTED, reading: "Playing", finished: "Finished", stopped: SET_ASIDE },
    times: "Times played",
    timesHint: "We count it when you mark it finished.",
    own: "Your progress",
    version: "version",
    versions: "Versions",
    chapter: { label: "Quest, level or area" },
    page: { label: "Time or checkpoint" },
    coverSearch: "game cover",
  },
  article: {
    label: "Article",
    noun: "article",
    plural: "articles",
    creator: "Writer",
    firstYear: "Year published",
    status: { unread: NOT_STARTED, reading: "Reading", finished: "Read", stopped: SET_ASIDE },
    times: "Times read",
    timesHint: "We count it when you mark it read.",
    own: "Your reading",
    version: "version",
    versions: "Versions",
    chapter: { label: "Section" },
    page: { label: "Paragraph" },
    coverSearch: "article",
  },
  talk: {
    label: "Talk",
    noun: "talk",
    plural: "talks",
    creator: "Speaker or host",
    firstYear: "Released",
    status: { unread: NOT_STARTED, reading: "In progress", finished: "Finished", stopped: SET_ASIDE },
    times: "Times heard",
    timesHint: "We count it when you mark it finished. New podcast episodes don’t count.",
    own: "Your progress",
    version: "version",
    versions: "Versions",
    chapter: { label: "Episode or part" },
    page: { label: "Time", hint: "For example 12:40." },
    coverSearch: "cover",
  },
};

export const wordsFor = (kind: Medium): Words => WORDS[kind];
/** "a book" or "an article". */
export const oneOf = (kind: Medium): string => `${kind === "article" ? "an" : "a"} ${WORDS[kind].noun}`;
export const MEDIUM_OPTIONS = MEDIA.map((value) => ({ value, label: WORDS[value].label }));

/** The one-word stage for a list that holds more than one medium. */
export const ANY_STATUS: StatusWords = {
  unread: NOT_STARTED,
  reading: "In progress",
  finished: "Finished",
  stopped: SET_ASIDE,
};

interface FactField {
  name: string;
  label: string;
  hint?: string;
  /** Whole numbers. Text when neither this nor options is set. */
  most?: number;
  options?: readonly { value: string; label: string }[];
  /** A calendar day, such as 2026-02-18. */
  isDate?: boolean;
  /** Asked for beside the title, because it says what the work is. */
  isMain?: boolean;
}

/** Details that only one medium has. Their names are stored, so a name is never reused or renamed. */
const FACTS: Record<Medium, readonly FactField[]> = {
  book: [],
  film: [
    { name: "runtime", label: "Minutes", most: 10_000 },
    { name: "cast", label: "Cast", hint: "Separate names with commas." },
    { name: "countries", label: "Country" },
    { name: "languages", label: "Language" },
  ],
  show: [
    { name: "seasons", label: "Seasons", most: 1000 },
    { name: "episodes", label: "Episodes", most: 100_000 },
    { name: "runtime", label: "Minutes in an episode", most: 10_000 },
    { name: "network", label: "Network" },
    { name: "endYear", label: "Last aired", most: 9999 },
    {
      name: "state",
      label: "Still running",
      options: [
        { value: "running", label: "Yes" },
        { value: "ended", label: "No, it has ended" },
      ],
    },
  ],
  game: [
    { name: "platforms", label: "Platforms", hint: "Separate them with commas." },
    { name: "publisher", label: "Publisher" },
    { name: "modes", label: "Modes", hint: "For example Single-player." },
    { name: "hours", label: "Hours played", most: 100_000 },
    {
      name: "form",
      label: "Type of game",
      options: [
        { value: "game", label: "Full game" },
        { value: "expansion", label: "Expansion" },
        { value: "remake", label: "Remake" },
        { value: "remaster", label: "Remaster" },
      ],
    },
    { name: "parent", label: "Based on", hint: "The game an expansion or remake belongs to." },
  ],
  article: [
    { name: "site", label: "Website or magazine" },
    { name: "published", label: "Date published", isDate: true },
    { name: "minutes", label: "Minutes to read", most: 10_000 },
  ],
  talk: [
    {
      // Its own name, because a game has a form with other choices.
      name: "kind",
      label: "Type of talk",
      isMain: true,
      options: [
        { value: "podcast", label: "Podcast" },
        { value: "sermon", label: "Sermon" },
        { value: "lecture", label: "Lecture" },
        { value: "interview", label: "Interview" },
        { value: "video", label: "Video" },
      ],
    },
    { name: "site", label: "Website, church or event" },
    { name: "published", label: "Date", isDate: true },
    { name: "runtime", label: "Minutes", most: 10_000 },
  ],
};
export const TALK_KINDS = FACTS.talk[0]!.options!;
export const factFields = (kind: Medium): readonly FactField[] => FACTS[kind];
/** What to call a work beside its title: "Podcast" for a talk whose kind is known, and "Movie" for a movie. */
export const kindName = (kind: Medium, form: string | null): string =>
  (kind === "talk" && TALK_KINDS.find((option) => option.value === form)?.label) || WORDS[kind].label;
/** The kind of a talk, as its facts hold it. */
export const formOf = (kind: Medium, facts: WorkFacts): string | null =>
  kind === "talk" && typeof facts.kind === "string" ? facts.kind : null;

/** The same name from what the library stores. */
export const storedKind = (kind: Medium, facts: string | null): string =>
  kindName(kind, formOf(kind, readFacts(kind, facts)));

/** A real day as the reader wrote it, with no time zone. */
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value);
}

const MAX_FACT = 500;
export type WorkFacts = Record<string, string | number>;
/** Loose at the edge. checkFacts then holds them to the fields of one medium. */
export const factsInput = z.record(z.string().max(40), z.union([z.string().max(MAX_FACT), z.int()]));

/** Keep the known fields of this medium. Returns null when a value does not fit its field. */
export function checkFacts(kind: Medium, facts: WorkFacts): WorkFacts | null {
  const kept: WorkFacts = {};
  const names = Object.keys(facts);
  if (names.some((name) => !FACTS[kind].some((field) => field.name === name))) return null;
  for (const { name, most, options, isDate } of FACTS[kind]) {
    const value = facts[name];
    if (value === undefined) continue;
    if (most !== undefined) {
      if (typeof value !== "number" || value < 0 || value > most) return null;
      kept[name] = value;
    } else {
      if (typeof value !== "string" || (options && value && !options.some((one) => one.value === value)))
        return null;
      if (isDate && value && !isCalendarDate(value)) return null;
      if (value.trim()) kept[name] = value.trim();
    }
  }
  return kept;
}

const stored = z.object({ v: z.literal(1) }).catchall(z.unknown());
/** Details that cannot be read are left out, so a damaged value never keeps a work from opening. */
export function readFacts(kind: Medium, text: string | null): WorkFacts {
  if (!text) return {};
  try {
    const facts: Record<string, unknown> = stored.parse(JSON.parse(text));
    delete facts.v;
    return checkFacts(kind, factsInput.parse(facts)) ?? {};
  } catch {
    return {};
  }
}
export const writeFacts = (facts: WorkFacts): string | null =>
  Object.keys(facts).length ? JSON.stringify({ v: 1, ...facts }) : null;

/** As the form holds them: every field of the medium, as text. */
export const factsText = (kind: Medium, facts: WorkFacts): Record<string, string> =>
  Object.fromEntries(FACTS[kind].map(({ name }) => [name, facts[name]?.toString() ?? ""]));
export const factsFrom = (kind: Medium, text: Record<string, string>): WorkFacts =>
  Object.fromEntries(
    FACTS[kind]
      .filter(({ name }) => text[name]?.trim())
      .map(({ name, most }) => [name, most === undefined ? text[name]!.trim() : Number(text[name])]),
  );
