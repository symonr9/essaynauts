import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import { plain } from "@/features/library/server/work-keys";
import type { Db } from "@/server/db/library";
import { note, noteImportMark } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import type { WorkRef } from "../shared/fields";
import {
  decodeText,
  DEFAULT_SETTINGS,
  FileProblem,
  type FileReading,
  readFile,
  type ReadNote,
  type ReadSettings,
  settingsKey,
  type Unreadable,
} from "../shared/read";
import { type Draft, LIMITS } from "../shared/review";
import { refKey } from "./works";

export interface SourceFile {
  name: string;
  origin: "folder" | "file" | "pasted";
  bytes: Uint8Array;
}
export interface StoredFile {
  name: string;
  origin: SourceFile["origin"];
  digest: string;
  problem: Unreadable | null;
  text: string | null;
}

const hash = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
export const digestOf = (bytes: Uint8Array) => hash(bytes);

export function openFile({ name, origin, bytes }: SourceFile): StoredFile {
  const file = { name, origin, digest: digestOf(bytes) };
  try {
    return { ...file, problem: null, text: decodeText(bytes) };
  } catch (error) {
    if (!(error instanceof FileProblem)) throw error;
    return { ...file, problem: error.reason, text: null };
  }
}

/** Read one file. Reading can find a problem that opening did not, such as a file without words. */
export function readStored(
  file: StoredFile,
  settings: ReadSettings,
  most: number = LIMITS.notes,
): { problem: Unreadable | null; reading: FileReading | null } {
  if (file.text === null) return { problem: file.problem, reading: null };
  try {
    return { problem: null, reading: readFile(file.text, settings, most) };
  } catch (error) {
    if (!(error instanceof FileProblem)) throw error;
    return { problem: error.reason, reading: null };
  }
}

/**
 * Everything the file says about a Note. Two that agree in all of it are the same Note. A few words such as “Loved it.”
 * with no work say too little, so they are the same only in the same file.
 */
const exactOf = (read: ReadNote, file: string | null) =>
  hash(
    JSON.stringify([
      !read.work && read.text.length < LONG_ENOUGH && !read.url ? file : null,
      read.kind,
      read.text,
      read.commentary,
      read.work && refKey(read.work),
      read.also.map(refKey),
      read.tags,
      read.chapter,
      read.page,
      read.speaker,
      read.url,
      read.date,
    ]),
  );
const LONG_ENOUGH = 40;
/** Short words such as “Loved it.” can belong to many Notes, so they count only at the same place in a file. */
const wordsOf = (text: string, place: string | null) => {
  const words = plain(text);
  if (words.length >= LONG_ENOUGH) return hash(words);
  return place && hash(JSON.stringify([place, words]));
};

export interface Prints {
  exact: string;
  words: string | null;
  place: string | null;
}

/** Fingerprints of each Note of a file. A place counts only when nothing else in the file shares it. */
export function printsOf(file: Pick<StoredFile, "name" | "origin">, notes: ReadNote[]): Prints[] {
  const name = plain(file.name);
  // Thousands of Notes can stand below one long heading, so keep a short key and work it out once.
  const headings = new Map<string, string>();
  const placeOf = ({ heading, kind }: ReadNote) => {
    let known = headings.get(heading);
    if (known === undefined) headings.set(heading, (known = hash(plain(heading))));
    return hash(JSON.stringify([name, known, kind]));
  };
  const keys = notes.map(placeOf);
  const times = new Map<string, number>();
  for (const key of keys) times.set(key, (times.get(key) ?? 0) + 1);
  return notes.map((read, index) => ({
    exact: exactOf(read, file.origin === "pasted" ? null : name),
    words: wordsOf(read.text, file.origin === "pasted" ? null : keys[index]!),
    place: file.origin !== "pasted" && times.get(keys[index]!) === 1 ? keys[index]! : null,
  }));
}

/** Whether two texts share most of their words, so one may be a later version of the other. */
function isAlike(a: string, b: string): boolean {
  const [one, other] = [a, b].map((text) => new Set(plain(text).match(/[\p{L}\p{N}]+/gu) ?? []));
  const shared = [...one!].filter((word) => other!.has(word)).length;
  const all = one!.size + other!.size - shared;
  return all > 0 && shared / all >= 0.5;
}

/** Whether an earlier text is most likely a part of this one, as a paragraph of a Quote that was divided. */
function isWithin(part: string, whole: string): boolean {
  const [some, all] = [part, whole].map((text) => new Set(plain(text).match(/[\p{L}\p{N}]+/gu) ?? []));
  return some!.size >= 8 && [...some!].filter((word) => all!.has(word)).length / some!.size >= 0.8;
}

/** What earlier imports brought. Read once for a whole import. */
export class Marks {
  private readonly exact = new Map<string, string | null>();
  private readonly words = new Map<string, string | null>();
  private readonly places = new Map<string, string>();
  private readonly ownerId: string;

  constructor(
    app: App,
    private readonly db: Db,
  ) {
    this.ownerId = app.ownerId;
    // The newest version of a place wins.
    for (const mark of db
      .select()
      .from(noteImportMark)
      .where(eq(noteImportMark.ownerId, app.ownerId))
      .orderBy(asc(noteImportMark.createdAt))
      .all()) {
      this.exact.set(mark.exact, mark.noteId);
      if (mark.words) this.words.set(mark.words, mark.noteId);
      if (mark.place && mark.noteId) this.places.set(mark.place, mark.noteId);
    }
  }

  find(prints: Prints, text: string): { known: "already" | "changed"; earlierId: string | null } | null {
    const same = this.exact.get(prints.exact);
    if (same !== undefined) return { known: "already", earlierId: same };
    const alike = prints.words ? this.words.get(prints.words) : undefined;
    if (alike !== undefined) return { known: "changed", earlierId: alike };
    const there = prints.place ? this.places.get(prints.place) : undefined;
    if (!there) return null;
    const earlier = this.db
      .select({ text: note.text, commentary: note.commentary })
      .from(note)
      .where(and(eq(note.id, there), eq(note.ownerId, this.ownerId)))
      .get();
    // A Thought may have become the comment of a Quote.
    const isLater =
      earlier &&
      (isAlike(earlier.text, text) || isAlike(earlier.commentary, text) || isWithin(earlier.text, text));
    return isLater ? { known: "changed", earlierId: there } : null;
  }

  has = ({ exact }: Prints) => this.exact.has(exact);
}

export interface NewRow extends Prints {
  id: string;
  position: number;
  file: number;
  line: number;
  read: Draft;
  original: string;
  known: "already" | "changed" | "twin" | null;
  earlierId: string | null;
}
export interface FileResult {
  problem: Unreadable | null;
  remarks: Pick<FileReading, "unknown" | "emptyHeadings" | "problems"> | null;
  /** How it was read, when it could be. */
  settings: ReadSettings | null;
}

export interface Earlier {
  digests: ReadonlySet<string>;
  ways: ReadSettings[];
}
/**
 * Which Notes of a file came in before, when it was read another way. They are split differently now, so they do not look
 * like the ones that are here.
 */
function readOtherwise(
  file: StoredFile,
  settings: ReadSettings,
  prints: Prints[],
  marks: Marks,
  { digests, ways }: Earlier,
) {
  if (digests.has(file.digest)) return () => true;
  /** The lines of Notes that are here already. */
  const lines = new Set<number>();
  if (!prints.every(marks.has)) {
    for (const way of ways) {
      if (settingsKey(way) === settingsKey(settings)) continue;
      const { reading } = readStored(file, way);
      if (!reading) continue;
      printsOf(file, reading.notes).forEach((print, at) => {
        const read = reading.notes[at]!;
        if (!marks.find(print, read.text)) return;
        const all = linesOf(read);
        // When only the words are known, a short line that this way of reading put above them can be new.
        for (const line of marks.has(print) ? all : all.slice(-read.text.split("\n").length)) lines.add(line);
      });
    }
  }
  return (read: ReadNote) => lines.size > 0 && linesOf(read).some((line) => lines.has(line));
}
const linesOf = ({ line, original }: ReadNote) => original.split("\n").map((_, index) => line + index);

/** What a review shows as its settings. When each file was read by its look, that is what was found in some of them. */
export function shownSettings(settings: ReadSettings, results: FileResult[]): ReadSettings {
  if (!settings.auto) return settings;
  const shown = { ...DEFAULT_SETTINGS, auto: true };
  for (const { settings: found } of results) {
    if (!found) continue;
    for (const key of ["blanks", "copied", "titled", "labels", "topics"] as const) shown[key] ||= found[key];
  }
  return shown;
}

/** Read every file into rows. `workId` names a work in this import, and makes one when it is new. */
export function readAll(
  files: StoredFile[],
  settings: ReadSettings,
  marks: Marks,
  workId: (ref: WorkRef) => string,
  earlier: Earlier,
): { rows: NewRow[]; results: FileResult[] } {
  const rows: NewRow[] = [];
  const seen = new Set<string>();
  const results = files.map((file, index): FileResult => {
    const { problem, reading } = readStored(file, settings, LIMITS.notes - rows.length);
    if (problem === "many") {
      throw new AppError(
        "too_many_notes",
        413,
        `These files hold more than ${LIMITS.notes.toLocaleString("en")} Notes. Import fewer files at a time.`,
      );
    }
    if (!reading) return { problem, remarks: null, settings: null };
    const prints = printsOf(file, reading.notes);
    const isOther = readOtherwise(file, reading.settings, prints, marks, earlier);
    reading.notes.forEach((read, at) => {
      const print = prints[at]!;
      const found = marks.find(print, read.text);
      const isTwin = seen.has(print.exact);
      seen.add(print.exact);
      const { kind, text, commentary, tags, chapter, page, speaker, url, date } = read;
      rows.push({
        ...print,
        id: randomUUID(),
        position: rows.length,
        file: index,
        line: read.line,
        original: read.original,
        known: found?.known ?? (isTwin ? "twin" : isOther(read) ? "changed" : null),
        earlierId: found?.earlierId ?? null,
        read: {
          kind,
          text,
          commentary,
          work: read.work && workId(read.work),
          also: [...new Set(read.also.map(workId))],
          tags,
          chapter,
          page,
          speaker,
          url,
          date,
        },
      });
    });
    const { unknown, emptyHeadings, problems } = reading;
    return { problem: null, remarks: { unknown, emptyHeadings, problems }, settings: reading.settings };
  });
  return { rows, results };
}

/** The first words of some Notes, to name them. */
export function titlesOf(app: App, ids: string[]): Map<string, string> {
  if (!ids.length) return new Map();
  const rows = app.db
    .select({ id: note.id, text: note.text })
    .from(note)
    .where(and(inArray(note.id, ids), eq(note.ownerId, app.ownerId)))
    .all();
  return new Map(rows.map(({ id, text }) => [id, shorten(text)]));
}
export const shorten = (text: string, most = 80) => {
  const line = text.trim().split("\n")[0]!;
  return line.length > most ? `${line.slice(0, most)}…` : line;
};
