import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { plain } from "@/features/library/server/work-keys";
import type { Db } from "@/server/db/library";
import { note, noteImportMark } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import type { WorkRef } from "../shared/fields";
import {
  decodeText,
  FileProblem,
  type FileReading,
  readFile,
  type ReadNote,
  type ReadSettings,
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
): { problem: Unreadable | null; reading: FileReading | null } {
  if (file.text === null) return { problem: file.problem, reading: null };
  try {
    return { problem: null, reading: readFile(file.text, settings) };
  } catch (error) {
    if (!(error instanceof FileProblem)) throw error;
    return { problem: error.reason, reading: null };
  }
}

/** Everything the file says about a Note. Two that agree in all of it are the same Note. */
const exactOf = (read: ReadNote) =>
  hash(
    JSON.stringify([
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
/** Short words such as “Loved it.” can belong to many Notes, so they say nothing about which one this is. */
const LONG_ENOUGH = 40;
const wordsOf = (text: string) => {
  const words = plain(text);
  return words.length < LONG_ENOUGH ? null : hash(words);
};

export interface Prints {
  exact: string;
  words: string | null;
  place: string | null;
}

/** Fingerprints of each Note of a file. A place counts only when nothing else in the file shares it. */
export function printsOf(file: Pick<StoredFile, "name" | "origin">, notes: ReadNote[]): Prints[] {
  const keys = notes.map(({ heading, kind }) => JSON.stringify([plain(file.name), plain(heading), kind]));
  const times = new Map<string, number>();
  for (const key of keys) times.set(key, (times.get(key) ?? 0) + 1);
  return notes.map((read, index) => ({
    exact: exactOf(read),
    words: wordsOf(read.text),
    place: file.origin !== "pasted" && times.get(keys[index]!) === 1 ? hash(keys[index]!) : null,
  }));
}

/** Whether two texts share most of their words, so one may be a later version of the other. */
function isAlike(a: string, b: string): boolean {
  const [one, other] = [a, b].map((text) => new Set(plain(text).match(/[\p{L}\p{N}]+/gu) ?? []));
  const shared = [...one!].filter((word) => other!.has(word)).length;
  const all = one!.size + other!.size - shared;
  return all > 0 && shared / all >= 0.5;
}

/** What earlier imports brought. Read once for a whole import. */
export class Marks {
  private readonly exact = new Map<string, string | null>();
  private readonly words = new Map<string, string | null>();
  private readonly places = new Map<string, string>();

  constructor(
    app: App,
    private readonly db: Db,
  ) {
    for (const mark of db
      .select()
      .from(noteImportMark)
      .where(eq(noteImportMark.ownerId, app.ownerId))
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
    const earlier = this.db.select({ text: note.text }).from(note).where(eq(note.id, there)).get();
    return earlier && isAlike(earlier.text, text) ? { known: "changed", earlierId: there } : null;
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
}

/** Read every file into rows. `workId` names a work in this import, and makes one when it is new. */
export function readAll(
  files: StoredFile[],
  settings: ReadSettings,
  marks: Marks,
  workId: (ref: WorkRef) => string,
): { rows: NewRow[]; results: FileResult[] } {
  const rows: NewRow[] = [];
  const seen = new Set<string>();
  const results = files.map((file, index): FileResult => {
    const { problem, reading } = readStored(file, settings);
    if (!reading) return { problem, remarks: null };
    if (rows.length + reading.notes.length > LIMITS.notes) {
      throw new AppError(
        "too_many_notes",
        413,
        `These files hold more than ${LIMITS.notes.toLocaleString("en")} Notes. Import fewer files at a time.`,
      );
    }
    const prints = printsOf(file, reading.notes);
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
        known: found?.known ?? (isTwin ? "twin" : null),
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
    return { problem: null, remarks: { unknown, emptyHeadings, problems } };
  });
  return { rows, results };
}

/** The first words of some Notes, to name them. */
export function titlesOf(db: Db, ids: string[]): Map<string, string> {
  if (!ids.length) return new Map();
  const rows = db.select({ id: note.id, text: note.text }).from(note).where(inArray(note.id, ids)).all();
  return new Map(rows.map(({ id, text }) => [id, shorten(text)]));
}
export const shorten = (text: string, most = 80) => {
  const line = text.trim().split("\n")[0]!;
  return line.length > most ? `${line.slice(0, most)}…` : line;
};
