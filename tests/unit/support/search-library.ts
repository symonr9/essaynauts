import { finderOf } from "@/features/search/server/finder";
import type { Embedder } from "@/features/search/server/embedder";
import type { Found } from "@/features/search/shared/search";
import library from "../../fixtures/search/library.json";
import { browserFor, type TestApp } from "./library";

interface SavedRecord {
  id: string;
  kind: string;
  text: string;
  book?: string;
  books?: string[];
  title?: string;
  thoughts?: string;
  tags?: string[];
  mark?: number[];
}
export interface LabeledQuery {
  /** Rules may be chosen on "tune". "held" only reports how they do elsewhere. */
  set: string;
  kind: string;
  text: string;
  /** Records that answer a search. */
  want: string[];
  /** Words an answer cannot do without. */
  needs?: string[];
}
export const queries: LabeledQuery[] = library.queries;

/** Save the invented library of tests/fixtures/search/library.json and read it for meaning. */
export async function savedLibrary(app: TestApp, embedder: Embedder) {
  const browse = browserFor(app);
  const ok = async (method: string, url: string, body?: unknown) => {
    const answer = await browse(method, url, body);
    if (answer.status !== 200) throw new Error(`${method} ${url}: ${answer.status} ${answer.text}`);
    return answer.body;
  };
  const finder = finderOf(app, embedder);
  const books = new Map<string, string>();
  for (const [name, book] of Object.entries(library.books)) {
    books.set(name, (await ok("POST", "/books", book)).id);
  }
  const names = new Map<string, string>();
  for (const {
    id,
    kind,
    text,
    book,
    thoughts,
    tags,
    mark,
    title,
    books: linked,
  } of library.records as SavedRecord[]) {
    if (kind === "essay") {
      const essay = await ok("POST", "/essays", { title, books: linked?.map((name) => books.get(name)) });
      await ok("PUT", `/essays/${essay.id}`, {
        operationId: `fixture-${id}`,
        baseRevision: 1,
        tab: "fixture-tab",
        title,
        document: { v: 1, mode: "source", content: text },
      });
      names.set(essay.id, id);
      continue;
    }
    const note = await ok("POST", "/notes", {
      kind,
      text,
      commentary: thoughts ?? "",
      tags: tags ?? [],
      bookId: book ? books.get(book) : null,
    });
    names.set(note.id, id);
    if (mark) {
      const [start, end] = mark;
      await ok("POST", `/notes/${note.id}/highlights`, { revision: note.revision, start, end, comment: "" });
    }
  }
  await finder.sync();
  await finder.readPassages();
  const search = async (text: string): Promise<string[]> =>
    (await ok("POST", "/search", { text })).results.map(
      (found: Found) => names.get(found.root.id) ?? "a book",
    );
  return { ok, finder, search };
}
