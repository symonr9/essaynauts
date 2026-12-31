import { and, eq } from "drizzle-orm";
import type { HomeSummary } from "@/features/home/shared/summary";
import type { MergePreview } from "@/features/library/shared/merge";
import type { Book, BookPage } from "@/features/library/shared/library";
import type { Note, NotePage } from "@/features/notes/shared/notes";
import {
  auditEvent,
  book,
  bookTag,
  creature,
  edition,
  essayBook,
  essayCitation,
  importLink,
  importRow,
  importSource,
  milestone,
  note,
  noteBook,
  noteTag,
  owner,
  planet,
  planetSource,
  plant,
  savedPrompt,
  savedPromptBook,
  specimen,
  tag,
  wonder,
} from "@/server/db/schema";
import { browserFor, openTestApp, removeTemporaryRoots } from "./support/library";

let app: ReturnType<typeof openTestApp>;
let browse: ReturnType<typeof browserFor>;
beforeEach(() => {
  app = openTestApp();
  browse = browserFor(app);
});
afterEach(() => app.close());
afterAll(removeTemporaryRoots);

const ok = async (method: string, url: string, body?: unknown) => {
  const reply = await browse(method, url, body);
  if (reply.status !== 200)
    throw new Error(`${method} ${url}: ${reply.status} ${JSON.stringify(reply.body)}`);
  app.testClock.advance(1000);
  return reply.body;
};
const addBook = (values: object = {}): Promise<Book> =>
  ok("POST", "/books", { title: "The Orchard Gate", author: "A. Vale", ...values });
const getBook = (id: string): Promise<Book> => ok("GET", `/books/${id}`);
const change = (item: Book, values: object): Promise<Book> =>
  ok("PATCH", `/books/${item.id}`, { baseRevision: item.revision, ...values });
const addNote = (values: object): Promise<Note> => ok("POST", "/notes", { kind: "thought", ...values });
const list = async (query: string): Promise<BookPage> => ok("GET", `/books?${query}`);
const titles = async (query: string) => (await list(query)).books.map((item) => item.title);
const notesOf = async (query = ""): Promise<string[]> =>
  ((await ok("GET", `/notes?${query}`)) as NotePage).notes.map((item) => item.text);

/** A second reader in the same library file, as a later shared installation could have. */
function addStranger() {
  const shared = { ownerId: "stranger", createdAt: "2026-01-01", updatedAt: "2026-01-01" };
  app.db.insert(owner).values({ id: "stranger", createdAt: "2026-01-01" }).run();
  app.db
    .insert(book)
    .values({ ...shared, id: "their-book", title: "Secret Garden", author: "B", status: "reading" })
    .run();
  app.db
    .insert(note)
    .values({ ...shared, id: "their-note", kind: "thought", revision: 1, text: "private marker" })
    .run();
}

describe("UI-13, UI-14 and LIB-36 what a Note card shows", () => {
  it("gives a short list its own length, and any other number a whole page", async () => {
    for (const text of ["One", "Two", "Three"]) await addNote({ text });
    const texts = async (query: string) => {
      const { notes, total, next } = (await ok("GET", `/notes?sort=added&${query}`)) as NotePage;
      return { texts: notes.map(({ text }) => text), total, hasMore: next !== null };
    };
    expect(await texts("limit=2")).toEqual({ texts: ["Three", "Two"], total: 3, hasMore: true });
    for (const wrong of ["0", "-1", "500", "x"])
      expect(await texts(`limit=${wrong}`)).toMatchObject({ total: 3, hasMore: false });
  });

  it("lists each Note with what it is about and its own tags", async () => {
    const [gate, river] = [await addBook(), await addBook({ title: "Low River" })];
    await addNote({ text: "About two", books: [river.id, gate.id], tags: ["Water", "Gates"] });
    await addNote({ text: "About nothing" });
    const { notes } = (await ok("GET", "/notes")) as NotePage;
    const shown = notes.map(({ text, books, tags }) => ({
      text,
      books: books.map(({ title }) => title),
      tags: tags.map(({ name }) => name),
    }));
    expect(shown).toEqual([
      { text: "About nothing", books: [], tags: [] },
      { text: "About two", books: ["Low River", "The Orchard Gate"], tags: ["Gates", "Water"] },
    ]);
  });

  it("says whether a Note has linked writing and reflections", async () => {
    const [one, other] = [await addNote({ text: "One" }), await addNote({ text: "Other" })];
    expect(one).toMatchObject({ hasLinks: false, hasReflections: false });
    await ok("POST", `/linked/note/${one.id}`, { kind: "note", id: other.id });
    await ok("POST", "/reflections", {
      id: "11111111-1111-4111-8111-111111111111",
      claim: "A claim",
      question: "",
      text: "An answer",
      decision: null,
      from: { kind: "note", id: one.id },
      evidence: [],
    });
    expect(await ok("GET", `/notes/${one.id}`)).toMatchObject({ hasLinks: true, hasReflections: true });
    expect(await ok("GET", `/notes/${other.id}`)).toMatchObject({ hasLinks: true, hasReflections: false });
    // What the list leaves out does not count, so no section opens on nothing.
    await ok("POST", `/notes/${other.id}/trash`);
    expect(await ok("GET", `/notes/${one.id}`)).toMatchObject({ hasLinks: false, hasReflections: true });
  });

  it("names only the reader's own works and tags", async () => {
    addStranger();
    const mine = await addNote({ text: "Mine", tags: ["Water"] });
    const { notes } = (await ok("GET", "/notes")) as NotePage;
    expect(notes.map(({ id, tags }) => ({ id, tags: tags.map(({ name }) => name) }))).toEqual([
      { id: mine.id, tags: ["Water"] },
    ]);
  });
});

describe("UI-11 what is being read now", () => {
  it("shows the newest few works in progress, and only the reader's own", async () => {
    addStranger();
    await addBook({ title: "Waiting" });
    const hidden = await addBook({ title: "Hidden", status: "reading" });
    await ok("POST", `/books/${hidden.id}/hide`);
    for (const title of ["One", "Two", "Three", "Four", "Five"]) await addBook({ title, status: "reading" });
    const film = await addBook({ title: "Tide", medium: "film", status: "reading" });
    const { reading } = (await ok("GET", "/home")) as HomeSummary;
    expect(reading.total).toBe(6);
    expect(reading.books.map(({ title }) => title)).toEqual(["Tide", "Five", "Four", "Three"]);
    expect(reading.books[0]).toMatchObject({ id: film.id, medium: "film", author: "A. Vale", cover: null });
    await change(film, { status: "finished" });
    expect(((await ok("GET", "/home")) as HomeSummary).reading.total).toBe(5);
  });
});

describe("LIB-30 when works were finished", () => {
  it("sorts by the date finished and leaves works without one at the end either way", async () => {
    await addBook({ title: "Undated", status: "finished" });
    await addBook({ title: "Year", status: "finished", finishedOn: "2024" });
    await addBook({ title: "Day", status: "finished", finishedOn: "2025-03-04" });
    await addBook({ title: "Month", status: "finished", finishedOn: "2025-02" });
    await addBook({ title: "Another undated" });
    expect((await titles("sort=finished&dir=desc")).slice(0, 3)).toEqual(["Day", "Month", "Year"]);
    expect((await titles("sort=finished&dir=asc")).slice(0, 3)).toEqual(["Year", "Month", "Day"]);
  });

  it("pages through dated and undated works without a gap or a repeat", async () => {
    for (let at = 0; at < 60; at++) {
      const year = `20${10 + (at % 15)}`;
      const finishedOn = at % 4 ? [year, `${year}-03`, `${year}-03-09`][at % 3] : null;
      await addBook({ title: `Work ${at}`, status: "finished", finishedOn });
    }
    for (const dir of ["asc", "desc"]) {
      const first = await list(`sort=finished&dir=${dir}`);
      const second = await list(`sort=finished&dir=${dir}&after=${encodeURIComponent(first.next!)}`);
      const all = [...first.books, ...second.books];
      expect(all).toHaveLength(60);
      expect(new Set(all.map(({ id }) => id)).size).toBe(60);
      const dates = all.map(({ finishedOn }) => finishedOn);
      const dated = dates.slice(0, 45).map(String);
      expect(dates.slice(45)).toEqual(Array(15).fill(null));
      expect(dated).toEqual(dir === "asc" ? [...dated].sort() : [...dated].sort().reverse());
      expect(second.next).toBeNull();
    }
  });

  it("keeps one year, however exact its dates are, and offers only years in use", async () => {
    addStranger();
    app.db.update(book).set({ finishedOn: "1999" }).where(eq(book.id, "their-book")).run();
    await addBook({ title: "Year", finishedOn: "2024" });
    await addBook({ title: "Day", finishedOn: "2024-03-04" });
    await addBook({ title: "Later", finishedOn: "2025-02" });
    const hidden = await addBook({ title: "Hidden", finishedOn: "2020" });
    await ok("POST", `/books/${hidden.id}/hide`);
    expect(await titles("sort=title&year=2024")).toEqual(["Day", "Year"]);
    expect(await titles("sort=title&year=20")).toHaveLength(3);
    expect(await ok("GET", "/finished-years")).toEqual({ years: ["2025", "2024"] });
  });
});

describe("LIB-31 changing many at once", () => {
  it("adds one tag to several works or Notes, and takes it off again", async () => {
    const [one, two, three] = [await addBook(), await addBook(), await addBook()];
    await ok("POST", `/tagged/books/${one.id}`, { name: "Trees" });
    expect(await ok("POST", "/tagged/books", { ids: [one.id, two.id], name: "trees" })).toEqual({
      changed: 1,
    });
    expect(app.db.select().from(tag).all()).toHaveLength(1);
    expect((await getBook(two.id)).tags.map(({ name }) => name)).toEqual(["Trees"]);
    expect((await getBook(three.id)).tags).toEqual([]);
    const off = { ids: [one.id, two.id, three.id], name: "TREES", off: true };
    expect(await ok("POST", "/tagged/books", off)).toEqual({ changed: 2 });
    expect(app.db.select().from(bookTag).all()).toEqual([]);
    // Taking off a tag that nobody has makes none.
    expect(await ok("POST", "/tagged/books", { ...off, name: "never" })).toEqual({ changed: 0 });
    expect(app.db.select().from(tag).all()).toHaveLength(1);
    const thought = await addNote({ text: "Bark" });
    expect(await ok("POST", "/tagged/notes", { ids: [thought.id], name: "Trees" })).toEqual({ changed: 1 });
  });

  it("changes nothing when one of them belongs to someone else or is gone", async () => {
    addStranger();
    const [mine, thought] = [await addBook(), await addNote({ text: "Bark" })];
    for (const theirs of ["their-book", "missing"]) {
      const reply = await browse("POST", "/tagged/books", { ids: [mine.id, theirs], name: "trees" });
      expect(reply.status).toBe(404);
    }
    expect(app.db.select().from(bookTag).all()).toEqual([]);
    expect(app.db.select().from(tag).all()).toEqual([]);
    for (const move of ["trash", "restore"]) {
      const reply = await browse("POST", `/notes/${move}`, { ids: [thought.id, "their-note"] });
      expect(reply.status).toBe(404);
    }
    expect(app.db.select().from(note).where(eq(note.id, "their-note")).get()!.trashedAt).toBeNull();
    expect(await notesOf()).toEqual(["Bark"]);
  });

  it("refuses an empty or endless list", async () => {
    const ids = Array.from({ length: 101 }, (_, at) => `id-${at}`);
    for (const wrong of [[], ids]) {
      expect((await browse("POST", "/tagged/books", { ids: wrong, name: "trees" })).status).toBe(400);
      expect((await browse("POST", "/notes/trash", { ids: wrong })).status).toBe(400);
      expect((await browse("POST", "/notes/restore", { ids: wrong })).status).toBe(400);
    }
    expect((await browse("POST", "/tagged/planets", { ids: ["a"], name: "trees" })).status).toBe(404);
  });

  it("moves several Notes to Trash and back, with their tags and dates", async () => {
    const [one, two] = [await addNote({ text: "One", tags: ["trees"] }), await addNote({ text: "Two" })];
    await addNote({ text: "Three" });
    const ids = [one.id, two.id];
    expect(await ok("POST", "/notes/trash", { ids })).toEqual({ moved: 2 });
    expect(await notesOf()).toEqual(["Three"]);
    expect(await notesOf("view=trash")).toHaveLength(2);
    // Again changes nothing, so a repeated request cannot move the time Trash was filled.
    expect(await ok("POST", "/notes/trash", { ids })).toEqual({ moved: 0 });
    expect(await ok("POST", "/notes/restore", { ids })).toEqual({ moved: 2 });
    expect(await notesOf()).toEqual(["Three", "Two", "One"]);
    expect(await ok("GET", `/notes/${one.id}`)).toMatchObject({
      updatedAt: one.updatedAt,
      tags: [{ name: "trees" }],
    });
  });
});

const preview = (into: Book, from: Book): Promise<MergePreview> =>
  ok("GET", `/books/${into.id}/merge/${from.id}`);
const mergeInput = (into: Book, from: Book) => ({
  from: from.id,
  baseRevision: into.revision,
  fromRevision: from.revision,
});
const merge = (into: Book, from: Book): Promise<Book> =>
  ok("POST", `/books/${into.id}/merge`, mergeInput(into, from));

describe("LIB-32 merging two entries", () => {
  it("brings Notes, links, essays, citations and tags together and removes the other entry", async () => {
    const into = await addBook({ tags: ["trees", "own"], edition: { isbn: "0000000010" } });
    const from = await addBook({ tags: ["Trees", "gates"], edition: { isbn: "0000000028", pages: 200 } });
    const quote = await addNote({ kind: "quote", text: "The gate was open.", bookId: from.id });
    const both = await addNote({ text: "About both", books: [into.id, from.id] });
    const only = await addNote({ text: "About one", books: [from.id] });
    const trashed = await addNote({ text: "Gone", books: [from.id] });
    await ok("POST", `/notes/${trashed.id}/trash`);
    const chosen = await ok("POST", "/essays", { title: "Chosen", books: [into.id, from.id] });
    const cites = await ok("POST", "/essays", { title: "Cites" });
    await ok("POST", `/essays/${cites.id}/citations`, {
      label: "gate",
      noteId: quote.id,
      words: quote.text,
    });
    expect(await preview(into, from)).toMatchObject({
      from: { id: from.id, title: from.title },
      notes: 3,
      essays: 2,
      tags: 1,
      editions: 1,
    });
    const merged = await merge(into, from);
    expect(merged.id).toBe(into.id);
    expect(merged.tags.map(({ name }) => name).sort()).toEqual(["gates", "own", "trees"]);
    expect(merged.editions.map(({ isbn }) => isbn).sort()).toEqual(["0000000010", "0000000028"]);
    expect(merged.preferredEditionId).toBe(into.preferredEditionId);
    expect(merged.essays.map(({ title }) => title).sort()).toEqual(["Chosen", "Cites"]);
    expect((await browse("GET", `/books/${from.id}`)).status).toBe(404);
    expect(await ok("GET", `/notes/${quote.id}`)).toMatchObject({
      source: { id: into.id },
      edition: { id: from.preferredEditionId },
      revision: quote.revision,
      updatedAt: quote.updatedAt,
    });
    expect((await ok("GET", `/notes/${both.id}`)).books).toHaveLength(1);
    expect((await ok("GET", `/notes/${only.id}`)).books).toMatchObject([{ id: into.id }]);
    expect((await ok("GET", `/notes/${trashed.id}`)).books).toMatchObject([{ id: into.id }]);
    expect(app.db.select().from(essayBook).where(eq(essayBook.essayId, chosen.id)).all()).toHaveLength(1);
    expect(app.db.select().from(essayCitation).get()).toMatchObject({ bookId: into.id, text: quote.text });
    expect(app.db.select().from(auditEvent).where(eq(auditEvent.action, "book.merge")).all()).toHaveLength(1);
    expect(app.db.select().from(auditEvent).where(eq(auditEvent.objectId, from.id)).all()).toEqual([]);
  });

  it("does not list one work twice on a Quote that also linked to the other entry", async () => {
    const [into, from] = [await addBook(), await addBook()];
    const quote = await addNote({ kind: "quote", text: "Open.", bookId: into.id, books: [from.id] });
    await merge(into, from);
    expect(await ok("GET", `/notes/${quote.id}`)).toMatchObject({ source: { id: into.id }, books: [] });
    expect(app.db.select().from(noteBook).all()).toEqual([]);
  });

  it("keeps what this entry says and fills only its blanks", async () => {
    const into = await addBook({ rating: 4, genre: "Fable", reflection: "Mine." });
    const from = await addBook({
      title: "Orchard Gate",
      author: "Vale",
      rating: 2,
      genre: "Novel",
      status: "finished",
      startedOn: "2023",
      finishedOn: "2024-02",
      readCount: 2,
      series: "Gates",
      seriesPlace: 2,
      firstYear: 1970,
      description: "A gate in an orchard.",
      reflection: "Theirs.",
      edition: { pages: 320 },
    });
    const merged = await merge(into, from);
    expect(merged).toMatchObject({
      title: "The Orchard Gate",
      author: "A. Vale",
      rating: 4,
      genre: "Fable",
      status: "finished",
      startedOn: "2023",
      finishedOn: "2024-02",
      readCount: 2,
      series: "Gates",
      seriesPlace: 2,
      firstYear: 1970,
      description: "A gate in an orchard.",
      // Both are the reader's own words, so neither is dropped.
      reflection: "Mine.\n\nTheirs.",
      preferredEditionId: from.preferredEditionId,
    });
    // An edition that says nothing and that nothing uses would only repeat the other one.
    expect(merged.editions).toHaveLength(1);
  });

  it("leaves details from a newer version as they are", async () => {
    const [into, from] = [
      await addBook({ medium: "film" }),
      await addBook({ medium: "film", facts: { runtime: 90 } }),
    ];
    const facts = JSON.stringify({ v: 9, runtime: "long" });
    app.db.update(book).set({ facts }).where(eq(book.id, into.id)).run();
    await merge(into, from);
    expect(app.db.select().from(book).where(eq(book.id, into.id)).get()!.facts).toBe(facts);
  });

  it("does not mix the dates of two readings", async () => {
    const into = await addBook({ status: "reading", startedOn: "2025-06" });
    const from = await addBook({ status: "finished", startedOn: "2019", finishedOn: "2020" });
    expect(await merge(into, from)).toMatchObject({
      status: "reading",
      startedOn: "2025-06",
      finishedOn: null,
      readCount: 1,
    });
  });

  it("joins the two halves of one reading, and says when a date does not fit", async () => {
    const [into, from] = [
      await addBook({ status: "finished", startedOn: "2024-01" }),
      await addBook({ status: "finished", finishedOn: "2024-02-18" }),
    ];
    expect(await preview(into, from)).toMatchObject({ startedOn: null, finishedOn: null });
    expect(await merge(into, from)).toMatchObject({ startedOn: "2024-01", finishedOn: "2024-02-18" });
    const later = await addBook({ status: "finished", startedOn: "2025" });
    const earlier = await addBook({ status: "finished", finishedOn: "2020-05" });
    expect(await preview(later, earlier)).toMatchObject({ startedOn: null, finishedOn: "2020-05" });
    expect(await merge(later, earlier)).toMatchObject({ startedOn: "2025", finishedOn: null });
  });

  it("fills in a cover that was lost, and leaves a chosen one alone", async () => {
    const cover = (item: Book, coverFile: string | null, coverSource: string) =>
      app.db.update(book).set({ coverFile, coverSource }).where(eq(book.id, item.id)).run();
    const stored = (item: Book) => app.db.select().from(book).where(eq(book.id, item.id)).get();
    const [into, from, third] = [await addBook(), await addBook(), await addBook()];
    cover(into, null, "uploaded");
    cover(from, "theirs.png", "page");
    app.db.update(book).set({ coverCrop: "theirs" }).where(eq(book.id, from.id)).run();
    cover(third, "third.png", "uploaded");
    const merged = await merge(into, from);
    expect(stored(into)).toMatchObject({ coverFile: "theirs.png", coverSource: "page", coverCrop: "theirs" });
    await merge(merged, third);
    expect(stored(into)).toMatchObject({ coverFile: "theirs.png", coverSource: "page", coverCrop: "theirs" });
  });

  it("never parts words from a catalog and their credit, or credits a reader's own", async () => {
    const make = async (lookupKey: string | null, description: string | null) => {
      const item = await addBook({ medium: "show", description });
      app.db.update(book).set({ lookupKey }).where(eq(book.id, item.id)).run();
      return item;
    };
    const after = async (into: Book, from: Book) => {
      const { description } = await preview(into, from);
      await merge(into, from);
      const row = app.db.select().from(book).where(eq(book.id, into.id)).get()!;
      return [row.lookupKey, row.description, description];
    };
    const [one, two] = ["tvmaze:1", "tvmaze:2"];
    expect(await after(await make(null, null), await make(one, "Lent."))).toEqual([one, "Lent.", false]);
    expect(await after(await make(null, "Mine."), await make(one, "Lent."))).toEqual([null, "Mine.", false]);
    expect(await after(await make(two, null), await make(one, "Lent."))).toEqual([two, null, true]);
    expect(await after(await make(one, null), await make(null, "Mine."))).toEqual([one, null, true]);
  });

  it("prefers the detailed edition both entries have over one that says nothing", async () => {
    const same = { isbn: "0000000010", pages: 200 };
    const [into, from] = [await addBook(), await addBook({ edition: same })];
    const known = await ok("POST", `/books/${into.id}/editions`, { ...same });
    const detailed = (known as Book).editions.find(({ pages }) => pages === 200)!;
    app.db
      .update(book)
      .set({ preferredEditionId: into.preferredEditionId })
      .where(eq(book.id, into.id))
      .run();
    const merged = await merge(await getBook(into.id), from);
    expect(merged.preferredEditionId).toBe(detailed.id);
    expect(merged.editions).toHaveLength(1);
  });

  it("joins two copies of the same edition, with the Quotes and imports that use it", async () => {
    const same = { isbn: "0000000010", pages: 200 };
    const [into, from] = [await addBook({ edition: same }), await addBook({ edition: same })];
    const quote = await addNote({ kind: "quote", text: "Open.", bookId: from.id });
    app.db
      .insert(importLink)
      .values({
        id: "link",
        ownerId: app.ownerId,
        sourceKey: "id:77",
        bookId: from.id,
        editionId: from.preferredEditionId!,
        applied: "{}",
        declined: "{}",
        updatedAt: app.timestamp(),
      })
      .run();
    expect((await merge(into, from)).editions).toHaveLength(1);
    expect((await ok("GET", `/notes/${quote.id}`)).edition.id).toBe(into.preferredEditionId);
    expect(app.db.select().from(importLink).get()).toMatchObject({
      bookId: into.id,
      editionId: into.preferredEditionId,
    });
  });

  it("keeps every planet and find, follows the entry that stays and says which finds go", async () => {
    const [into, from, third] = [
      await addBook({ title: "First" }),
      await addBook({ title: "Second" }),
      await addBook({ title: "Third" }),
    ];
    const found = { ownerId: app.ownerId, name: "x", recipe: "{}", foundAt: "2026-01-01" };
    const { id: home } = app.db.select().from(planet).get()!;
    // A planet of the other entry too, from before planets had names.
    const old = { id: "old", ownerId: app.ownerId, seed: "s", name: null, recipe: "{}" };
    app.db
      .insert(planet)
      .values({ ...old, growsFrom: "2026-01-01", createdAt: "2026-01-01", revealedAt: "2026-01-01" })
      .run();
    app.db.insert(planetSource).values({ planetId: "old", bookId: from.id, addedAt: "2026-01-01" }).run();
    app.db
      .insert(specimen)
      .values({
        ...{ ...found, id: "pine", kind: "flora", bookId: from.id, planetId: home },
        ...{ tier: "common", signature: "pine", offers: "seed", needs: "light" },
      })
      .run();
    for (const { id } of [into, from]) await addNote({ kind: "thought", text: "A tide", books: [id] });
    const [low, high] = [from.id, third.id].sort() as [string, string];
    const [a, b] = [into.id, from.id].sort() as [string, string];
    app.db
      .insert(wonder)
      .values([
        { ...found, id: "kept", kind: "artifact", bookId: into.id },
        { ...found, id: "extra", kind: "artifact", bookId: from.id },
        { ...found, id: "moved", kind: "celestial", bookId: low, otherBookId: high },
        { ...found, id: "between", kind: "celestial", bookId: a, otherBookId: b },
      ])
      .run();
    expect(await preview(into, from)).toMatchObject({ residents: 1, artifacts: 1, events: 0, between: true });
    await merge(into, from);
    expect(app.db.select().from(planet).all()).toHaveLength(2);
    // It goes by the title of its work, so hiding that work still takes the name.
    expect(app.db.select().from(planet).where(eq(planet.id, "old")).get()!.name).toBeNull();
    const sources = app.db.select().from(planetSource).where(eq(planetSource.planetId, "old")).all();
    expect(sources.map(({ bookId }) => bookId)).toEqual([into.id]);
    expect(app.db.select().from(specimen).get()).toMatchObject({ bookId: into.id, planetId: home });
    expect(app.db.select().from(plant).all()).toMatchObject([{ bookId: into.id }, { bookId: into.id }]);
    const left = app.db.select().from(wonder).all();
    expect(left.map(({ id }) => id).sort()).toEqual(["kept", "moved"]);
    const pair = left.find(({ id }) => id === "moved")!;
    expect([pair.bookId, pair.otherBookId]).toEqual([into.id, third.id].sort());
  });

  it("says when Flora from an older version that nobody has seen yet goes", async () => {
    const [into, from] = [await addBook(), await addBook()];
    for (const { id } of [into, from])
      app.db
        .insert(milestone)
        .values({
          ...{ id: `start-${id}`, ownerId: app.ownerId, bookId: id, kind: "started" },
          ...{ seed: "s", source: "import", createdAt: "2026-01-01" },
        })
        .run();
    expect(await preview(into, from)).toMatchObject({ residents: 0, flora: 1 });
  });

  it("drops an event that would name the same two works twice", async () => {
    const [into, from, third] = [await addBook(), await addBook(), await addBook()];
    const found = { ownerId: app.ownerId, name: "x", recipe: "{}", foundAt: "2026-01-01" };
    const pair = (one: Book) => {
      const [bookId, otherBookId] = [one.id, third.id].sort() as [string, string];
      return { ...found, kind: "celestial" as const, bookId, otherBookId };
    };
    app.db
      .insert(wonder)
      .values([
        { ...pair(into), id: "first" },
        { ...pair(from), id: "second" },
      ])
      .run();
    expect(await preview(into, from)).toMatchObject({ events: 1 });
    await merge(into, from);
    expect(app.db.select().from(wonder).all()).toMatchObject([{ id: "first" }]);
  });

  it("gives an unread article the planet of the other", async () => {
    const [into, from] = [
      await addBook({ medium: "article" }),
      await addBook({ medium: "article", status: "finished", url: "https://example.com/gate" }),
    ];
    const before = app.db.select().from(planetSource).get()!;
    expect(before.bookId).toBe(from.id);
    expect(await merge(into, from)).toMatchObject({ status: "finished", url: "https://example.com/gate" });
    expect(app.db.select().from(planetSource).all()).toEqual([{ ...before, bookId: into.id }]);
  });

  it("follows the entry in records that keep its ID as text", async () => {
    const [into, from] = [await addBook(), await addBook()];
    const draft = await ok("POST", "/essays", { title: "Draft" });
    app.db
      .update(creature)
      .set({ context: JSON.stringify({ v: 1, bookIds: [from.id], themes: [] }) })
      .where(eq(creature.essayId, draft.id))
      .run();
    app.db
      .insert(importSource)
      .values({
        id: "source",
        ownerId: app.ownerId,
        place: 0,
        title: "Gate",
        person: "",
        show: "",
        text: "words",
        lines: 1,
        state: "sorted",
        proposal: JSON.stringify({
          works: [{ title: "Gate, first copy", author: "", medium: "book", book: { id: from.id } }],
          notes: [],
          by: "",
        }),
        createdAt: app.timestamp(),
      })
      .run();
    const editor = crypto.randomUUID();
    const before = await ok("POST", "/note-import/sources/source/open", { editor });
    await merge(into, from);
    // The tab that has it open would write the old ID back.
    const kept = await browse("PUT", "/note-import/sources/source", {
      editor,
      proposal: before.proposal,
    });
    expect(kept.body.error.code).toBe("review_moved");
    expect(app.db.select().from(creature).get()!.context).toContain(into.id);
    expect(app.db.select().from(importSource).get()!.proposal).toContain(into.id);
    // Its title matches nothing, so only the ID can find the entry again.
    const opened = await ok("POST", "/note-import/sources/source/open", { editor: crypto.randomUUID() });
    expect(opened.proposal.works).toMatchObject([{ book: { id: into.id } }]);
  });

  it("keeps a saved prompt that names either entry, once", async () => {
    const [into, from] = [await addBook(), await addBook()];
    const shared = { ownerId: app.ownerId, text: "Why?", createdAt: app.timestamp() };
    app.db
      .insert(savedPrompt)
      .values([
        { ...shared, id: "both", promptKey: "a" },
        { ...shared, id: "one", promptKey: "b" },
      ])
      .run();
    app.db
      .insert(savedPromptBook)
      .values([
        { promptId: "both", bookId: into.id },
        { promptId: "both", bookId: from.id },
        { promptId: "one", bookId: from.id },
      ])
      .run();
    await merge(into, from);
    expect(app.db.select().from(savedPromptBook).all()).toEqual([
      { promptId: "both", bookId: into.id },
      { promptId: "one", bookId: into.id },
    ]);
  });

  it("changes nothing when saving fails at the end", async () => {
    const [into, from] = [await addBook(), await addBook({ status: "finished", tags: ["x"] })];
    await addNote({ text: "One", books: [from.id] });
    const tables = [book, bookTag, edition, milestone, planet, noteBook, auditEvent];
    const dump = () => tables.map((table) => app.db.select().from(table).all());
    const before = dump();
    app.faults.abortWrites = true;
    expect((await browse("POST", `/books/${into.id}/merge`, mergeInput(into, from))).status).not.toBe(200);
    app.faults.abortWrites = false;
    expect(dump()).toEqual(before);
  });

  it("refuses itself, another kind of work, a stranger's entry and one that changed since", async () => {
    addStranger();
    const [into, from, film] = [await addBook(), await addBook(), await addBook({ medium: "film" })];
    const status = async (one: Book, two: { id: string; revision: number }) =>
      (await browse("POST", `/books/${one.id}/merge`, mergeInput(one, two as Book))).status;
    expect(await status(into, into)).toBe(400);
    expect(await status(into, film)).toBe(409);
    expect(await status(into, { id: "their-book", revision: 1 })).toBe(404);
    expect((await browse("GET", `/books/${into.id}/merge/their-book`)).status).toBe(404);
    expect((await browse("GET", `/books/their-book/merge/${into.id}`)).status).toBe(404);
    const newer = await change(from, { rating: 3 });
    expect(await status(into, from)).toBe(409);
    await change(into, { rating: 3 });
    expect(await status(into, newer)).toBe(409);
    expect(app.db.select().from(book).where(eq(book.ownerId, app.ownerId)).all()).toHaveLength(3);
  });

  it("waits while a library import is open, and leaves finished ones readable", async () => {
    const [into, from] = [await addBook(), await addBook()];
    const csv = "Book Id,Title,Author,Exclusive Shelf\n77,Another Gate,A. Vale,read\n";
    const opened = await browse("POST", "/imports", new TextEncoder().encode(csv));
    expect(opened.status).toBe(200);
    expect((await browse("POST", `/books/${into.id}/merge`, mergeInput(into, from))).body.error.code).toBe(
      "import_open",
    );
    await ok("POST", `/imports/${opened.body.id}/end`);
    app.db.update(importRow).set({ bookId: from.id }).run();
    await merge(into, from);
    expect(app.db.select().from(importRow).get()).toMatchObject({ bookId: into.id });
  });

  it("refuses reflections that are too long to keep together", async () => {
    const [into, from] = [
      await addBook({ reflection: "a".repeat(30_000) }),
      await addBook({ reflection: "b".repeat(30_000) }),
    ];
    const reply = await browse("POST", `/books/${into.id}/merge`, mergeInput(into, from));
    expect(reply.body.error.code).toBe("too_long");
    expect(await getBook(from.id)).toMatchObject({ reflection: "b".repeat(30_000) });
  });

  it("leaves no row that still points at the removed entry", async () => {
    const [into, from] = [await addBook(), await addBook({ status: "finished", tags: ["x"] })];
    await addNote({ text: "One", books: [from.id], tags: ["x"] });
    await merge(into, from);
    expect(app.db.select().from(noteTag).all()).toHaveLength(1);
    const dump = [book, bookTag, edition, milestone, planet, noteBook, specimen].flatMap((table) =>
      app.db.select().from(table).all(),
    );
    expect(JSON.stringify(dump)).not.toContain(from.id);
    expect(
      app.db
        .select()
        .from(edition)
        .where(and(eq(edition.bookId, into.id)))
        .all(),
    ).toHaveLength(1);
  });
});
