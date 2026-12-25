import fs from "node:fs";
import path from "node:path";
import type {
  LinkedPage,
  Reflection,
  ReflectionPage,
  Subject,
  SubjectPage,
} from "@/features/connections/shared/connections";
import { exportWriting } from "@/features/connections/server/export";
import { plainText } from "@/features/essays/shared/document";
import { fromSource } from "@/features/essays/shared/markdown";
import {
  auditEvent,
  connection,
  owner,
  note as noteTable,
  reflection as reflectionTable,
  subject as subjectTable,
} from "@/server/db/schema";
import { browserFor, openTestApp, removeTemporaryRoots, type TestApp } from "./support/library";

let app: TestApp;
let browse: ReturnType<typeof browserFor>;
beforeEach(() => {
  app = openTestApp();
  browse = browserFor(app);
});
afterEach(() => app.close());
afterAll(removeTemporaryRoots);

const ok = async (method: string, path: string, body?: unknown) => {
  const reply = await browse(method, path, body);
  if (reply.status !== 200) throw new Error(`${method} ${path}: ${reply.status} ${reply.text}`);
  return reply.body;
};
const thought = (text: string) => ok("POST", "/notes", { kind: "thought", text });
const essay = (title: string) => ok("POST", "/essays", { title });
const trash = (id: string) => ok("POST", `/essays/${id}/move/trash`);
const linked = async (kind: string, id: string): Promise<string[]> =>
  ((await ok("GET", `/linked/${kind}/${id}`)) as LinkedPage).links.map((item) => item.title).sort();
const link = (kind: string, id: string, other: string, otherId: string) =>
  ok("POST", `/linked/${kind}/${id}`, { kind: other, id: otherId });

describe("WIKI-02 subjects and links", () => {
  it("keeps links and the main essay through a rename, and unlinks without deleting", async () => {
    const trust: Subject = await ok("POST", "/subjects", { name: " Trust " });
    const study = await essay("The gatekeeper");
    const other = await essay("Who waits");
    const idea = await thought("Nobody checked the rope.");
    expect(await ok("PATCH", `/subjects/${trust.id}`, { mainEssayId: study.id })).toMatchObject({
      name: "Trust",
      links: 1,
      mainEssay: { title: "The gatekeeper" },
    });
    await link("essay", study.id, "note", idea.id);
    await link("essay", other.id, "essay", study.id);
    await link("essay", study.id, "essay", other.id);
    expect(await linked("essay", study.id)).toEqual(["Nobody checked the rope.", "Trust", "Who waits"]);
    expect(await linked("note", idea.id)).toEqual(["The gatekeeper"]);
    expect(await linked("essay", other.id)).toEqual(["The gatekeeper"]);

    await ok("PUT", `/essays/${study.id}`, {
      operationId: "11111111-1111-4111-8111-111111111111",
      tab: "tab-for-tests",
      baseRevision: 1,
      title: "The keeper of the gate",
      document: study.content.document,
    });
    await ok("PATCH", `/subjects/${trust.id}`, { name: "Trust and doubt" });
    expect(await linked("note", idea.id)).toEqual(["The keeper of the gate"]);
    expect((await ok("GET", `/subjects/${trust.id}`)).mainEssay.title).toBe("The keeper of the gate");

    const [first] = ((await ok("GET", `/linked/essay/${other.id}`)) as LinkedPage).links;
    expect((await browse("DELETE", `/linked/note/${idea.id}/${first!.id}`)).status).toBe(404);
    await ok("DELETE", `/linked/essay/${other.id}/${first!.id}`);
    expect(await linked("essay", study.id)).toEqual(["Nobody checked the rope.", "Trust and doubt"]);
    expect((await ok("GET", `/essays/${other.id}`)).title).toBe("Who waits");
  });

  it("hides and restores links with Trash, counts included, and removes only the subject", async () => {
    const trust: Subject = await ok("POST", "/subjects", { name: "Trust" });
    const study = await essay("Study");
    const idea = await thought("Idea");
    await ok("PATCH", `/subjects/${trust.id}`, { mainEssayId: study.id });
    await link("subject", trust.id, "note", idea.id);
    await trash(study.id);
    expect(await ok("GET", `/subjects/${trust.id}`)).toMatchObject({ links: 1, mainEssay: null });
    expect(await ok("GET", `/linked/subject/${trust.id}`)).toMatchObject({ total: 1 });
    expect((await browse("POST", `/linked/note/${idea.id}`, { kind: "essay", id: study.id })).status).toBe(
      404,
    );
    await ok("POST", `/essays/${study.id}/move/restore`);
    expect(await ok("GET", `/subjects/${trust.id}`)).toMatchObject({
      links: 2,
      mainEssay: { title: "Study" },
    });
    const main = ((await ok("GET", `/linked/subject/${trust.id}`)) as LinkedPage).links.find(
      (item) => item.kind === "essay",
    )!;
    await ok("DELETE", `/linked/subject/${trust.id}/${main.id}`);
    expect((await ok("GET", `/subjects/${trust.id}`)).mainEssay).toBeNull();
    await ok("DELETE", `/subjects/${trust.id}`);
    expect(await linked("note", idea.id)).toEqual([]);
    expect(((await ok("GET", "/subjects")) as SubjectPage).total).toBe(0);
  });

  it("refuses a repeated name, a link to itself and records of another reader", async () => {
    const trust: Subject = await ok("POST", "/subjects", { name: "Trust" });
    expect((await browse("POST", "/subjects", { name: "TRUST" })).status).toBe(409);
    expect(
      (await browse("POST", `/linked/subject/${trust.id}`, { kind: "subject", id: trust.id })).status,
    ).toBe(400);
    const now = app.timestamp();
    app.db.insert(owner).values({ id: "other-reader", createdAt: now }).run();
    app.db
      .insert(subjectTable)
      .values({ id: "theirs", ownerId: "other-reader", name: "Hidden", key: "hidden", createdAt: now })
      .run();
    app.db
      .insert(noteTable)
      .values({
        id: "their-note",
        ownerId: "other-reader",
        kind: "quote",
        revision: 1,
        text: "Hidden words",
        createdAt: now,
        updatedAt: now,
      })
      .run();
    app.db
      .insert(connection)
      .values({ id: "their-link", ownerId: "other-reader", pair: "x", subjectId: "theirs", createdAt: now })
      .run();
    app.db
      .insert(reflectionTable)
      .values({
        id: "their-reflection",
        ownerId: "other-reader",
        revision: 1,
        claim: "Hidden",
        text: "Hidden",
        createdAt: now,
      })
      .run();
    const tries: [string, string, object?][] = [
      ["GET", "/subjects/theirs"],
      ["PATCH", "/subjects/theirs", { name: "Mine" }],
      ["DELETE", "/subjects/theirs"],
      ["GET", "/linked/subject/theirs"],
      ["PATCH", `/subjects/${trust.id}`, { mainEssayId: "their-essay" }],
      ["DELETE", `/linked/subject/${trust.id}/their-link`],
      ["PATCH", "/reflections/their-reflection", { baseRevision: 1, claim: "A", text: "B" }],
      ["DELETE", "/reflections/their-reflection"],
      ["POST", `/linked/subject/${trust.id}`, { kind: "note", id: "their-note" }],
      ["POST", "/reflections", { claim: "A", text: "B", from: { kind: "subject", id: "theirs" } }],
      [
        "POST",
        "/reflections",
        { claim: "A", text: "B", evidence: [{ noteId: "their-note", start: 0, end: 6, words: "Hidden" }] },
      ],
    ];
    for (const [method, path, body] of tries) {
      expect([path, (await browse(method, path, body)).status]).toEqual([path, 404]);
    }
    expect(JSON.stringify(await ok("GET", "/subjects"))).not.toContain("Hidden");
    expect((await ok("GET", "/reflections")).total).toBe(0);
  });
});

async function unpack(): Promise<Map<string, string>> {
  const reply = await browse("POST", "/export/writing", {});
  expect(reply.status).toBe(200);
  const files = new Map<string, string>();
  const bytes = Buffer.from(await reply.response.arrayBuffer());
  for (let at = 0; bytes.readUInt32LE(at) === 0x04034b50;) {
    const [size, name] = [bytes.readUInt32LE(at + 18), bytes.readUInt16LE(at + 26)];
    const from = at + 30 + name;
    files.set(bytes.toString("utf8", at + 30, from), bytes.toString("utf8", from, from + size));
    at = from + size;
  }
  return files;
}

describe("1D review", () => {
  it("exports exact words under safe names, and nothing from Trash or removed citations", async () => {
    const verse = "Tide *out*,\n# not a heading\n[gate](x) open.\n";
    await ok("POST", "/notes", { kind: "quote", text: verse });
    const binned = await thought("BINNED-THOUGHT");
    await ok("POST", `/notes/${binned.id}/trash`);
    const cited = await ok("POST", "/notes", { kind: "quote", text: "DROPPED-CITATION" });
    const draft = await essay("CON");
    await ok("POST", `/essays/${draft.id}/citations`, {
      noteId: cited.id,
      label: "dropped",
      start: 0,
      end: 16,
      words: "DROPPED-CITATION",
    });
    await ok("POST", `/notes/${cited.id}/trash`);
    for (const name of ["../../x", "C:\\x", "NUL", "\u202ehidden"]) await ok("POST", "/subjects", { name });
    const day = { kind: "anecdote", text: "We moved to the coast.", happenedOn: "2019-07" };
    const moved = await ok("POST", "/notes", day);
    const files = await unpack();
    // A file to read says a date in words, and the record beside it is exact.
    const [, coast] = [...files].find(([, words]) => words.includes(day.text))!;
    expect(coast).toContain("Happened: Jul 2019");
    expect(coast).not.toContain(moved.createdAt);
    expect(JSON.parse(files.get("relationships.json")!).notes).toContainEqual(
      expect.objectContaining({ id: moved.id, happenedOn: "2019-07", recordedAt: moved.createdAt }),
    );
    for (const name of files.keys()) {
      expect(name).toMatch(
        /^(?:(?:notes|essays|subjects)\/[\p{L}\p{N}-]+-[0-9a-f]{8}\.md|relationships\.json)$/u,
      );
    }
    const all = [...files.values()].join("\n");
    expect(all).not.toContain("BINNED-THOUGHT");
    expect(all).not.toContain("DROPPED-CITATION");
    const [, page] = [...files].find(([name, words]) => name.startsWith("notes/") && words !== coast)!;
    const { doc } = fromSource(page!);
    const quoted = doc.content!.find((node) => node.type === "blockquote")!;
    expect(plainText(quoted)).toBe(verse.trim());
  });

  it("stops an export that is too large, with a clear message", async () => {
    await thought("Some words.");
    expect(() => exportWriting(app, 10)).toThrow("too large");
  });

  it("pages through subjects, links and reflections once each", async () => {
    const hub: Subject = await ok("POST", "/subjects", { name: "Hub" });
    for (let index = 0; index < 55; index++) {
      const made = await ok("POST", "/subjects", { name: `Topic ${index}` });
      await link("subject", hub.id, "subject", made.id);
      if (index < 25) {
        await ok("POST", "/reflections", {
          claim: `C${index}`,
          text: "T",
          from: { kind: "subject", id: hub.id },
        });
      }
      if (index % 7 === 0) app.testClock.advance(1000);
    }
    const all = async (path: string, name: string) => {
      const ids: string[] = [];
      for (let after = ""; ;) {
        const page = await ok("GET", `${path}after=${encodeURIComponent(after)}`);
        ids.push(...page[name].map((item: { id: string }) => item.id));
        if (!page.next) return [ids.length, new Set(ids).size, page.total];
        after = page.next;
      }
    };
    expect(await all("/subjects?", "subjects")).toEqual([56, 56, 56]);
    expect(await all(`/linked/subject/${hub.id}?`, "links")).toEqual([55, 55, 55]);
    expect(await all(`/reflections?kind=subject&id=${hub.id}&`, "reflections")).toEqual([25, 25, 25]);
  });

  it("refuses evidence the Quote does not say, and saves a repeated request once", async () => {
    const quote = await ok("POST", "/notes", { kind: "quote", text: "She kept her word." });
    const id = "22222222-2222-4222-8222-222222222222";
    const body = (words: string) => ({
      id,
      claim: "C",
      text: "T",
      evidence: [{ noteId: quote.id, start: 0, end: 8, words }],
    });
    expect((await browse("POST", "/reflections", body("She lost"))).status).toBe(409);
    expect((await ok("GET", "/reflections")).total).toBe(0);
    await ok("POST", "/reflections", body("She kept"));
    await ok("POST", "/reflections", body("She kept"));
    expect((await ok("GET", "/reflections")).total).toBe(1);
  });

  it("keeps everything else when a linked main essay is deleted for good", async () => {
    const trust: Subject = await ok("POST", "/subjects", { name: "Trust" });
    const study = await essay("Study");
    await ok("PATCH", `/subjects/${trust.id}`, { mainEssayId: study.id });
    await ok("POST", "/reflections", { claim: "C", text: "T", from: { kind: "essay", id: study.id } });
    const [item] = ((await ok("GET", `/linked/subject/${trust.id}`)) as LinkedPage).links;
    expect(item).toMatchObject({ main: true, detail: "Essay · Draft · Main essay" });
    await trash(study.id);
    expect((await browse("DELETE", `/linked/essay/${study.id}/${item!.id}`)).status).toBe(404);
    await ok("POST", "/trash/delete", { items: [{ id: study.id, keepCreature: false }] });
    expect(await ok("GET", `/subjects/${trust.id}`)).toMatchObject({ links: 0, mainEssay: null });
    expect((await ok("GET", "/reflections")).reflections).toMatchObject([{ claim: "C", from: null }]);
  });

  it("records a removal without its words, and leaves none in the library file", async () => {
    const gone = await ok("POST", "/subjects", { name: "SUBJECT-MARKER" });
    const said = await ok("POST", "/reflections", { claim: "CLAIM-MARKER", text: "T" });
    await ok("DELETE", `/subjects/${gone.id}`);
    await ok("DELETE", `/reflections/${said.id}`);
    const trail = app.db.select().from(auditEvent).all();
    expect(trail.map((row) => row.action)).toEqual(
      expect.arrayContaining(["subject.delete", "reflection.delete"]),
    );
    expect(trail.some((row) => [gone.id, said.id].includes(row.objectId!))).toBe(false);
    for (const name of fs.readdirSync(app.root).filter((file) => file.startsWith("library.sqlite"))) {
      const bytes = fs.readFileSync(path.join(app.root, name));
      expect([name, bytes.includes("SUBJECT-MARKER"), bytes.includes("CLAIM-MARKER")]).toEqual([
        name,
        false,
        false,
      ]);
    }
  });
});

describe("WIKI-03 and WIKI-04 dated reflections", () => {
  const begin = async () => {
    const trust: Subject = await ok("POST", "/subjects", { name: "Trust" });
    const quote = await ok("POST", "/notes", { kind: "quote", text: "She broke her word to keep him safe." });
    const save = (text: string, decision: string | null): Promise<Reflection> =>
      ok("POST", "/reflections", {
        claim: "Breaking a promise always shows disloyalty.",
        text,
        decision,
        from: { kind: "subject", id: trust.id },
        evidence: [{ noteId: quote.id, start: 4, end: 18, words: "broke her word" }],
      });
    return { trust, quote, save };
  };

  it("keeps two judgments in order with their words, and a correction adds none", async () => {
    const { trust, quote, save } = await begin();
    const first = await save("It does.", "keep");
    app.testClock.advance(24 * 60 * 60_000);
    const second = await save("Not if it protectd him.", "qualify");
    const fixed: Reflection = await ok("PATCH", `/reflections/${second.id}`, {
      baseRevision: 1,
      claim: second.claim,
      text: "Not if it protected him.",
    });
    expect(fixed).toMatchObject({ createdAt: second.createdAt, revision: 2 });
    expect(
      (await browse("PATCH", `/reflections/${second.id}`, { baseRevision: 1, claim: "x", text: "y" })).status,
    ).toBe(409);
    const path = `/reflections?kind=subject&id=${trust.id}`;
    const page: ReflectionPage = await ok("GET", path);
    expect(page.reflections.map((item) => item.text)).toEqual(["Not if it protected him.", "It does."]);
    expect(page.reflections[1]!.evidence).toMatchObject([{ text: "broke her word", changed: false }]);

    await ok("PATCH", `/notes/${quote.id}`, { baseRevision: 1, text: "He broke his word." });
    expect(((await ok("GET", path)) as ReflectionPage).reflections[1]!.evidence).toMatchObject([
      { text: "broke her word", changed: true },
    ]);
    await ok("POST", `/notes/${quote.id}/trash`);
    await ok("POST", "/notes/delete", { ids: [quote.id] });
    await ok("DELETE", `/subjects/${trust.id}`);
    const all: ReflectionPage = await ok("GET", "/reflections");
    expect(all.reflections.map((item) => item.id)).toEqual([second.id, first.id]);
    expect(all.reflections[0]).toMatchObject({
      from: null,
      evidence: [{ text: "broke her word", noteId: null }],
    });
  });

  it("exports linked writing, and a removed reflection leaves no trace", async () => {
    const { trust, quote, save } = await begin();
    const marker = "MARKER-7F3A";
    const gone = await save(marker, null);
    const study = await essay("Who waits?");
    const hidden = await essay("In the bin");
    await link("essay", study.id, "subject", trust.id);
    await link("essay", hidden.id, "subject", trust.id);
    await trash(hidden.id);
    const article = { title: "The Slow Tide", medium: "article", url: "https://harbor.example/story" };
    await ok("POST", "/books", article);
    const before = await unpack();
    expect([...before.values()].join()).toContain(marker);
    expect([...before.values()].join()).not.toContain("In the bin");
    const data = JSON.parse(before.get("relationships.json")!);
    expect(data).toMatchObject({ format: "essaynauts-writing", version: 1 });
    expect(data.books).toContainEqual(expect.objectContaining(article));
    expect(data.links).toEqual([
      [
        { kind: "essay", id: study.id },
        { kind: "subject", id: trust.id },
      ],
    ]);
    for (const { file } of [...data.notes, ...data.essays, ...data.subjects, ...data.reflections]) {
      expect(before.has(file)).toBe(true);
    }
    const page = before.get(data.subjects[0].file)!;
    expect(page).toContain(`](../${data.essays[0].file})`);
    expect(before.get(data.notes[0].file)).toContain("> She broke her word to keep him safe.");

    await ok("DELETE", `/reflections/${gone.id}`);
    const after = await unpack();
    expect([...after.values()].join()).not.toContain(marker);
    expect((await ok("GET", `/essays/${study.id}`)).title).toBe("Who waits?");
    expect((await ok("GET", `/notes/${quote.id}`)).text).toContain("broke her word");
  });
});
