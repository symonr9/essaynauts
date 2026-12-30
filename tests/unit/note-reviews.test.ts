import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { eq } from "drizzle-orm";
import type { AddInput, ImportNote, OpenedReview, Proposal } from "@/features/note-import/shared/import";
import { MOST_REVIEWS, type SavedSources } from "@/features/note-import/shared/sources";
import { auditEvent, importSource, note, owner } from "@/server/db/schema";
import { browserFor, openTestApp, removeTemporaryRoots, type TestApp } from "./support/library";

const PASTED = "> A lamp is a small promise.\n\nThe tide is slow.\n\nBread before talk.";
const TAB = randomUUID();

let app: TestApp;
let browse: ReturnType<typeof browserFor>;
beforeEach(() => {
  app = openTestApp();
  browse = browserFor(app);
});
afterEach(() => app.close());
afterAll(removeTemporaryRoots);

const ok = async (method: string, url: string, body?: unknown) => {
  const answer = await browse(method, url, body);
  if (answer.status !== 200) throw new Error(`${method} ${url}: ${answer.status} ${answer.text}`);
  return answer.body;
};
const sort = (text = PASTED): Promise<Proposal & { id: string }> =>
  ok("POST", "/note-import/sort", { text, isPlain: true });
const list = (): Promise<SavedSources> => ok("GET", "/note-import/sources");
const open = (id: string, editor = TAB): Promise<OpenedReview> =>
  ok("POST", `/note-import/sources/${id}/open`, { editor });
const save = (id: string, proposal: Proposal, editor = TAB) =>
  browse("PUT", `/note-import/sources/${id}`, { editor, proposal });
const inputOf = (sourceId: string, { works }: Proposal, notes: ImportNote[], isLast: boolean): AddInput => ({
  sourceId,
  editor: TAB,
  isLast,
  works: works.map(({ title, author, medium, book }) => ({
    title,
    author,
    medium,
    bookId: book?.id ?? null,
  })),
  notes: notes.map(({ id, kind, text, comment, speaker, work, chapter, page, tags }) => ({
    id,
    kind,
    text,
    comment,
    speaker,
    work,
    chapter,
    page,
    tags,
  })),
});
const add = (...input: Parameters<typeof inputOf>) => browse("POST", "/note-import", inputOf(...input));
const saved = () => app.db.select().from(note).all();

describe("NF-12 a review that is saved", () => {
  it("is kept as soon as it is sorted, and opens again with every change", async () => {
    const { id, ...proposal } = await sort();
    expect((await list()).reviews).toMatchObject([
      { id, title: "A lamp is a small promise.", notes: 3, added: 0 },
    ]);
    // It is no part of a long import.
    expect((await list()).sources).toEqual([]);
    const opened = await open(id);
    expect(opened).toEqual({ proposal, text: PASTED, added: 0, isSameTab: false });
    const [one, two, three] = proposal.notes;
    const changed: Proposal = {
      ...proposal,
      notes: [
        { ...one!, tags: ["light"], isIn: true },
        { ...two!, out: "reader" },
        { ...three!, text: "Bread first." },
      ],
    };
    expect((await save(id, changed)).status).toBe(200);
    expect((await open(id)).proposal).toEqual(changed);
    expect((await list()).reviews[0]).toMatchObject({ notes: 2 });
    expect(saved()).toEqual([]);
  });

  it("adds some Notes now and keeps the others for later", async () => {
    const { id, ...proposal } = await sort();
    const [one, two, three] = proposal.notes;
    await open(id);
    // Asking twice after a lost answer changes nothing more.
    for (let time = 0; time < 2; time++) expect((await add(id, proposal, [one!], false)).status).toBe(200);
    expect(saved()).toHaveLength(1);
    expect((await list()).reviews).toMatchObject([{ id, notes: 2, added: 1 }]);
    const left = await open(id);
    expect(left.added).toBe(1);
    expect(left.proposal.notes.map(({ text }) => text)).toEqual([two!.text, three!.text]);
    for (let time = 0; time < 2; time++)
      expect((await add(id, proposal, [two!, three!], true)).status).toBe(200);
    expect(saved()).toHaveLength(3);
    expect(await list()).toMatchObject({ sources: [], reviews: [] });
    expect(app.db.select().from(importSource).all()).toEqual([]);
  });

  it("does the same for one source of a long import, and counts all of its Notes", async () => {
    const blank = { person: "", show: "", kind: null, medium: "book" };
    const text = "Salt\n\nThe sea.\n\nThe sand.";
    await ok("POST", "/note-import/sources", { sources: [{ ...blank, title: "Salt", text }] });
    await ok("POST", "/note-import/run", { isPlain: true });
    while ((await list()).run.isRunning) await new Promise(setImmediate);
    const { id } = (await list()).sources[0]!;
    const first = (await open(id)).proposal;
    expect(first.works[0]!.book).toBeNull();
    await add(id, first, [first.notes[0]!], false);
    expect((await list()).sources).toMatchObject([{ state: "sorted", notes: 1, added: 1 }]);
    // The work was added with the first Note, so the others go to the same one.
    const next = (await open(id)).proposal;
    expect(next.works[0]!.book).toMatchObject({ title: "Salt" });
    await add(id, next, next.notes, true);
    expect((await list()).sources).toMatchObject([{ state: "added", notes: 2 }]);
    expect((await ok("GET", "/books")).books).toHaveLength(1);
  });

  it("keeps the work and the choices of the reader when it opens again", async () => {
    await ok("POST", "/books", { title: "The Slow Tide", author: "A. Vale" });
    const { books } = await ok("GET", "/books");
    const { id: bookId } = books[0];
    const { id, ...proposal } = await sort();
    await open(id);
    const book = { id: bookId, title: "The Slow Tide", author: "A. Vale", medium: "book" as const };
    // The notes call it something else, so its name alone would not find it again.
    const works = [{ title: "Tides", author: "", medium: "book" as const, book }];
    await ok("POST", "/notes", { kind: "thought", text: proposal.notes[1]!.text });
    const notes = proposal.notes.map((one, index) => ({ ...one, work: 0, isIn: index === 1 }));
    await save(id, { ...proposal, works, notes });
    const again = (await open(id)).proposal;
    expect(again.works[0]!.book).toMatchObject({ id: bookId });
    // One that the reader put in stays in, although the library has the same words by now.
    expect(again.notes[1]).toMatchObject({ out: "", isIn: true });
  });

  it("belongs to the tab that opened it last", async () => {
    const { id, ...proposal } = await sort();
    await open(id);
    const other = randomUUID();
    await open(id, other);
    const behind = await save(id, { ...proposal, notes: [] });
    expect(behind).toMatchObject({ status: 409, body: { error: { code: "review_moved" } } });
    expect((await add(id, proposal, proposal.notes, true)).body.error.code).toBe("review_moved");
    expect(saved()).toEqual([]);
    expect((await save(id, proposal, other)).status).toBe(200);
    expect((await open(id, other)).proposal.notes).toHaveLength(3);
  });

  it("never takes back a Note that was added, and lets go of the pasted text", async () => {
    const { id, ...proposal } = await sort();
    await open(id);
    await add(id, proposal, [proposal.notes[0]!], false);
    expect(app.db.select().from(importSource).get()!.text).toBe("");
    // The answer to the add was lost, so the page still sends what it had.
    expect((await save(id, proposal)).status).toBe(200);
    expect((await open(id)).proposal.notes.map(({ text }) => text)).toEqual(
      proposal.notes.slice(1).map(({ text }) => text),
    );
    expect((await list()).reviews).toMatchObject([{ notes: 2, added: 1 }]);
  });

  it("says whether another tab had it meanwhile", async () => {
    const { id } = await sort();
    await open(id);
    expect((await open(id)).isSameTab).toBe(true);
    await open(id, randomUUID());
    expect((await open(id)).isSameTab).toBe(false);
  });

  it("adds a new work once when two reviews name it", async () => {
    const works = [{ title: "Salt", author: "A. Vale", medium: "book" as const, book: null }];
    for (const text of ["The sea.", "The sand."]) {
      const { id, ...proposal } = await sort(text);
      await open(id);
      const notes = proposal.notes.map((one) => ({ ...one, work: 0 }));
      expect((await add(id, { ...proposal, works }, notes, true)).status).toBe(200);
    }
    expect((await ok("GET", "/books")).books).toHaveLength(1);
    // A film of the same name is another work.
    const { id, ...proposal } = await sort("The salt.");
    await open(id);
    const film = [{ ...works[0]!, medium: "film" as const }];
    await add(id, { ...proposal, works: film }, [{ ...proposal.notes[0]!, work: 0 }], true);
    expect((await ok("GET", "/books")).books).toHaveLength(2);
  });

  it("keeps a film apart from the book of the same name when it opens again", async () => {
    const { id, ...proposal } = await sort("The sea.\n\nThe sand.");
    await open(id);
    const works = (["book", "film"] as const).map((medium) => ({
      title: "Salt",
      author: "A. Vale",
      medium,
      book: null,
    }));
    const notes = proposal.notes.map((one, work) => ({ ...one, work }));
    await ok("PUT", `/note-import/sources/${id}`, { editor: TAB, proposal: { ...proposal, works, notes } });
    await add(id, { ...proposal, works }, [notes[0]!], false);
    const left = (await open(id)).proposal;
    expect(left.works.map(({ book }) => book?.medium ?? null)).toEqual(["book", null]);
  });

  it("adds a work once when the reader gave two the same name", async () => {
    const { id, ...proposal } = await sort("The sea.\n\nThe sand.");
    await open(id);
    const works = [1, 2].map(() => ({ title: "Salt", author: "", medium: "book" as const, book: null }));
    const notes = proposal.notes.map((one, work) => ({ ...one, work }));
    expect((await add(id, { ...proposal, works }, notes, true)).status).toBe(200);
    expect((await ok("GET", "/books")).books).toHaveLength(1);
  });

  it("is not named after a Note that has left it", async () => {
    const { id, ...proposal } = await sort();
    await open(id);
    await add(id, proposal, [proposal.notes[0]!], false);
    expect(JSON.stringify(app.db.select().from(importSource).get())).not.toContain("small promise");
  });

  it("stays apart from a long import and lets go of its words when it is dropped", async () => {
    const { id } = await sort();
    const blank = { title: "Salt", person: "", show: "", kind: null, medium: "book" };
    await ok("POST", "/note-import/sources", { sources: [{ ...blank, text: "Salt\nThe sea." }] });
    await ok("DELETE", "/note-import/sources");
    expect((await list()).reviews).toHaveLength(1);
    await ok("DELETE", `/note-import/sources/${id}`);
    expect((await list()).reviews).toEqual([]);
    const holds = ["", "-wal"].some((end) => {
      const file = `${app.library.sqlite.name}${end}`;
      return fs.existsSync(file) && fs.readFileSync(file).includes("small promise");
    });
    expect(holds).toBe(false);
  });

  it("belongs to its reader, and leaves no words in the log", async () => {
    const { id, ...proposal } = await sort();
    await open(id);
    await save(id, proposal);
    expect(JSON.stringify(app.db.select().from(auditEvent).all())).not.toMatch(/lamp|tide|bread/i);
    app.db.insert(owner).values({ id: "stranger", createdAt: "2026-01-01" }).run();
    app.db.update(importSource).set({ ownerId: "stranger" }).where(eq(importSource.id, id)).run();
    expect((await list()).reviews).toEqual([]);
    expect((await browse("POST", `/note-import/sources/${id}/open`, { editor: TAB })).status).toBe(404);
    expect((await save(id, proposal)).status).toBe(404);
    expect((await add(id, proposal, proposal.notes, false)).status).toBe(409);
  });

  it("refuses a broken review and more than it can keep, before anything is sorted", async () => {
    const { id, ...proposal } = await sort();
    await open(id);
    const refused = await save(id, { ...proposal, notes: [{ ...proposal.notes[0]!, work: 4 }] });
    expect(refused.status).toBe(400);
    expect((await save(id, { ...proposal, notes: [{ ...proposal.notes[0]!, id: "no" }] })).status).toBe(400);
    const [row] = app.db.select().from(importSource).all();
    for (let at = 1; at < MOST_REVIEWS; at++)
      app.db
        .insert(importSource)
        .values({ ...row!, id: randomUUID() })
        .run();
    const full = await browse("POST", "/note-import/sort", { text: PASTED, isPlain: true });
    expect(full).toMatchObject({ status: 409, body: { error: { code: "reviews_full" } } });
  });
});
