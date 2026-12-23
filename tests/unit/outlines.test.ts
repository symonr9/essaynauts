import { countWords } from "@/features/essays/shared/document";
import { asDoc, exportMarkdown, fromSource } from "@/features/essays/shared/markdown";
import { headingsOf, STARTERS } from "@/features/essays/shared/outlines";
import { browserFor, openTestApp, removeTemporaryRoots, type TestApp } from "./support/library";

let app: TestApp;
let browse: ReturnType<typeof browserFor>;
beforeEach(() => {
  app = openTestApp();
  browse = browserFor(app);
});
afterEach(() => {
  app.close();
  removeTemporaryRoots();
});

const save = (body: object) => browse("POST", "/outlines", body);
const begin = async (outline: string | null) => (await browse("POST", "/essays", { outline })).body;

describe("OUTL-01 begin an essay from an outline", () => {
  it.each(STARTERS)(
    "starts $name with its headings and keeps hints out of the text",
    async ({ id, sections }) => {
      const essay = await begin(id);
      expect(headingsOf(asDoc(essay.content.document)).map(({ text }) => text)).toEqual(
        sections.map(({ text }) => text),
      );
      const markdown = exportMarkdown("", essay.content.document);
      for (const { hint } of sections) expect(markdown).not.toContain(hint);
      expect(essay.outline.sections).toEqual(sections);
      // Headings count toward the minimum, as they do in any essay.
      expect(essay.wordCount).toBe(countWords(asDoc(essay.content.document)));
      expect(essay.wordCount).toBeGreaterThan(0);
    },
  );

  it("starts blank without one and refuses one that is not there", async () => {
    expect(await begin(null)).toMatchObject({ outline: null, wordCount: 0 });
    expect((await browse("POST", "/essays", { outline: "starter:none" })).status).toBe(404);
    expect((await browse("GET", "/essays")).body.essays).toHaveLength(1);
  });

  it("gives each essay its own copy, which stays when the outline goes", async () => {
    const { id } = (await save({ name: "Mine", sections: [{ level: 2, text: "First" }] })).body;
    const [one, two] = [await begin(id), await begin(id)];
    const saved = await browse("PUT", `/essays/${one.id}`, {
      operationId: "operation-1",
      baseRevision: 1,
      tab: "tab-0001",
      title: "Changed",
      document: { v: 1, mode: "source", content: "## Other" },
    });
    expect(saved.status).toBe(200);
    expect((await browse("DELETE", `/outlines/${id}`)).status).toBe(200);
    expect((await browse("GET", "/outlines")).body.outlines).toEqual([]);
    const second = (await browse("GET", `/essays/${two.id}`)).body;
    expect(headingsOf(asDoc(second.content.document))).toEqual([{ level: 2, text: "First" }]);
    expect(second.unlocked).toBe(false);
    expect((await browse("DELETE", `/outlines/${id}`)).status).toBe(404);
  });
});

describe("OUTL-02 save an outline", () => {
  it("offers headings only, without quotations, citations or images", () => {
    const { doc } = fromSource(
      [
        "# One *big* idea",
        "Private words.",
        "> ## A quoted heading",
        "",
        "## Evidence[^gate]",
        "",
        "- ## In a list",
        "",
        "### ![alt words](images/cat-01234567.png)",
        "",
        "[^gate]: The source.",
      ].join("\n\n"),
    );
    expect(headingsOf(doc)).toEqual([
      { level: 1, text: "One big idea" },
      { level: 2, text: "Evidence" },
    ]);
  });

  it("stores only names and headings, once for a repeated request", async () => {
    const id = crypto.randomUUID();
    const body = { id, name: "  My   way ", sections: [{ level: 3, text: " A\n b " }] };
    expect((await save(body)).body).toEqual({ id, name: "My way", sections: [{ level: 3, text: "A b" }] });
    await save(body);
    expect((await browse("GET", "/outlines")).body.outlines).toHaveLength(1);
  });

  it.each([
    ["no name", { name: " ", sections: [{ level: 2, text: "A" }] }],
    ["no headings", { name: "A", sections: [] }],
    ["an empty heading", { name: "A", sections: [{ level: 2, text: "  " }] }],
    ["an unknown level", { name: "A", sections: [{ level: 7, text: "A" }] }],
    ["a hint", { name: "A", sections: [{ level: 2, text: "A", hint: "B" }] }],
    ["too many", { name: "A", sections: Array.from({ length: 41 }, () => ({ level: 2, text: "A" })) }],
  ])("refuses %s", async (_name, body) => {
    expect((await save(body)).status).toBe(400);
  });

  it("stops at 100", async () => {
    for (let index = 0; index < 100; index++) await save({ name: "A", sections: [{ level: 2, text: "A" }] });
    expect((await save({ name: "A", sections: [{ level: 2, text: "A" }] })).status).toBe(409);
  });
});
