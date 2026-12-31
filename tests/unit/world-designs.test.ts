import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { emptyDocument } from "@/features/essays/shared/document";
import { floraDesign } from "@/features/worlds/shared/drawn";
import {
  type DrawnWorld,
  drawnWorldColors,
  drawThing,
  isWorldPicture,
  THING,
  worldDesign,
} from "@/features/worlds/shared/drawn-world";
import {
  describePlanet,
  drawGlobe,
  makePlanet,
  planetColors,
  planetRecipe,
  type Stage,
  withWorldDesign,
} from "@/features/worlds/shared/planet";
import type { PlanetDetails } from "@/features/worlds/shared/planets";
import type { DesignLine, SpecimenPage } from "@/features/worlds/shared/worlds";
import { planet, planetSource, specimen } from "@/server/db/schema";
import { browserFor, openTestApp, removeTemporaryRoots, type TestApp } from "./support/library";

const read = (file: string) => JSON.parse(fs.readFileSync(path.resolve("docs/ai", file), "utf8"));
const example = read("examples/fauna-design.v1.json");
const plantExample = read("examples/flora-design.v1.json");
const worldExample = read("examples/world-design.v1.json");

let folder: string;
let app: TestApp;
let browse: ReturnType<typeof browserFor>;
interface Work {
  title: string;
  words: string[];
}
let sent: {
  system: string;
  input: Work & { taken: string[]; rarity: string; work?: Work; works?: Work[]; themes?: string[] };
}[];
/** What the stand-in replies. It never reaches a real provider. */
let reply: () => Response | Promise<Response>;
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
const says = (value: unknown, stop_reason = "end_turn") =>
  json({
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }],
    stop_reason,
    usage: { input_tokens: 100, output_tokens: 20 },
  });
/** Another design each time, by name and by shape. */
let made = 0;
const another = () => ({
  ...example,
  name: `Creature ${++made}`,
  power: "It glows.",
  parts: [...example.parts, { shape: "box", color: 1, at: [2, 43 - made, 4, 43], flat: false }],
});

beforeAll(async () => {
  const { keywordLines } = await import("../../scripts/words.mjs");
  folder = fs.mkdtempSync(path.join(os.tmpdir(), "essaynauts-designs-"));
  fs.writeFileSync(path.join(folder, "keywords.txt"), `${(keywordLines() as string[]).join("\n")}\n`);
});
beforeEach(() => {
  process.env.ESSAYNAUTS_KEYWORDS = path.join(folder, "keywords.txt");
  app = openTestApp();
  browse = browserFor(app);
  sent = [];
  made = 0;
  reply = () => says(another());
  app.network = {
    ...app.network,
    claude: "https://api.anthropic.com",
    fetch: async (_, init = {}) => {
      if (!init.body) return json({ data: [], has_more: false });
      const body = JSON.parse(String(init.body));
      sent.push({ system: body.system, input: JSON.parse(body.messages[0].content) });
      return reply();
    },
  };
});
afterEach(() => app.close());
afterAll(() => {
  delete process.env.ESSAYNAUTS_KEYWORDS;
  fs.rmSync(folder, { recursive: true });
  removeTemporaryRoots();
});

const ok = async (method: string, url: string, body?: unknown) => {
  const answer = await browse(method, url, body);
  if (answer.status !== 200) throw new Error(`${method} ${url}: ${answer.status} ${answer.text}`);
  return answer.body;
};
const withClaude = () => ok("PUT", "/answers/keys/claude", { key: "synthetic-key-for-tests-only-0000" });
const designs = (change: object) => ok("PATCH", "/answers", { designs: change });
const next = (): Promise<DesignLine> => ok("POST", "/designs/next");
const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
async function unlock(
  title = "Chess with My Father",
  text = "The board waited in the kitchen while Porfiry moved a rook. ",
) {
  const { id } = await ok("POST", "/essays", { books: [] });
  const now = await ok("GET", `/essays/${id}`);
  await ok("PUT", `/essays/${id}`, {
    baseRevision: now.revision,
    operationId: randomUUID(),
    title,
    tab: "tab-one-two",
    document: { ...emptyDocument(), content: { type: "doc", content: [paragraph(text.repeat(60))] } },
    action: "unlock",
  });
  return id as string;
}
const settle = () => ok("POST", "/worlds/settle");
/** Start a design and hold its reply until the test lets it go. */
async function held(answer: () => Response) {
  let release = () => {};
  const { length } = sent;
  reply = () => new Promise((done) => (release = () => done(answer())));
  await settle();
  const making = next();
  for (let wait = 0; sent.length === length; wait++) {
    if (wait > 400) throw new Error("Nothing was sent.");
    await new Promise((done) => setTimeout(done, 5));
  }
  return { making, release: () => release() };
}

describe("BW-38 planets and Flora from a model", () => {
  const isWorld = (system: string) => system.includes("one small imaginary planet");
  const isPlant = (system: string) => system.includes("one small imaginary plant ");
  const worldReply = () => ({ ...worldExample, name: `World ${++made}` });
  const plantReply = () => ({
    ...plantExample,
    name: `Plant ${++made}`,
    power: "It hums.",
    parts: [...plantExample.parts, { shape: "box", color: 1, at: [2, 43 - made, 4, 43], flat: false }],
  });
  /** Whatever was asked for last. */
  const fitting = () => {
    const { system } = sent.at(-1)!;
    return says(isWorld(system) ? worldReply() : isPlant(system) ? plantReply() : another());
  };
  beforeEach(() => {
    reply = fitting;
  });
  const addNotes = async (id: string, count = 5, text = "Nets and oars by the lighthouse") => {
    for (let at = 0; at < count; at++) await ok("POST", "/notes", { kind: "thought", text, books: [id] });
  };
  /** A work that brings a planet. With `grown`, its Notes bring a plant too. */
  const add = async ({ grown = false, ...more }: { grown?: boolean; title?: string } = {}) => {
    const { id } = await ok("POST", "/books", {
      title: "The Slow Harbor",
      author: "A. Vale",
      description: "A keeper repairs nets beside a lighthouse. Then Porfiry rows to the island.",
      ...more,
    });
    if (grown) await addNotes(id);
    const { planetId } = app.db.select().from(planetSource).where(eq(planetSource.bookId, id)).get()!;
    return { work: id as string, id: planetId };
  };
  const planetOf = async (id: string) => ((await ok("GET", `/planets/${id}`)) as PlanetDetails).planet;
  const flora = () => app.db.select().from(specimen).where(eq(specimen.kind, "flora")).all();
  const inputs = () => sent.map(({ system, input }) => ({ isWorld: isWorld(system), ...input }));
  const makeAll = async () => {
    await settle();
    for (let tries = 0; ; tries++) {
      const line = await next();
      if (!line.waiting || line.hold) return;
      if (tries > 10) throw new Error("The line never ends.");
    }
  };

  it.each([
    ["flora-design", floraDesign, plantExample],
    ["world-design", worldDesign, worldExample],
  ])("matches the documented contract %s", (name, contract, sample) => {
    expect(contract.parse(sample)).toEqual(sample);
    expect(contract.safeParse({ ...sample, extra: 1 }).success).toBe(false);
    for (const key of Object.keys(sample))
      expect(contract.safeParse({ ...sample, [key]: undefined }).success).toBe(false);
    expect(read(`schemas/${name}.v1.schema.json`)).toMatchObject(z.toJSONSchema(contract));
  });

  const drawn: DrawnWorld = { v: 1, ...worldExample };
  const nothing = { title: "", genre: null, description: null, tags: [] };
  it("draws a design on the same globe, inside its colors, at every stage", () => {
    for (let seed = 0; seed < 40; seed++) {
      const recipe = withWorldDesign(makePlanet(`seed-${seed}`, nothing), drawn);
      expect(planetRecipe.parse(JSON.parse(JSON.stringify(recipe)))).toEqual(recipe);
      const stages = ([0, 1, 2] as Stage[]).map((stage) => drawGlobe(recipe, stage, 6, "forest"));
      for (const { width, height, data } of stages) {
        expect([width, height]).toEqual([80, 80]);
        expect(Math.max(...data)).toBeLessThanOrEqual(planetColors(recipe).length);
      }
      expect(stages[0]!.data).not.toEqual(stages[2]!.data);
      expect(describePlanet(recipe, 2)).toMatchObject({
        landscape: worldExample.about,
        change: worldExample.stages.finished,
        feature: worldExample.feature,
      });
    }
    expect(drawnWorldColors(drawn).every((color) => /^#[0-9a-f]{6}$/.test(color))).toBe(true);
  });

  it("stands each thing on the ground, wherever the model put it", () => {
    const { data } = drawThing(
      {
        ...drawn,
        things: [
          { name: "a box", parts: [{ shape: "box", color: 0, at: [-3, -4, 3, 3], flat: false }] },
          ...drawn.things,
        ],
      },
      0,
    );
    const rows = [...data].flatMap((ink, at) => (ink ? [Math.floor(at / THING)] : []));
    expect(Math.max(...rows)).toBe(THING - 1);
    expect(rows.length).toBeGreaterThanOrEqual(7 * 8);
  });

  it("refuses land that looks like sea, a speck and markings that hide the land", () => {
    const { surface, things } = drawn;
    expect(isWorldPicture(drawn)).toBe(true);
    expect(isWorldPicture({ ...drawn, surface: { ...surface, land: surface.sea } })).toBe(false);
    const speck = {
      name: "a dot",
      parts: [{ shape: "box" as const, color: 0, at: [7, 7, 8, 8], flat: false }],
    };
    expect(isWorldPicture({ ...drawn, things: [speck, ...things] })).toBe(false);
    const cover = { shape: "box" as const, color: 0, at: [0, 0, 47, 47], flat: true };
    expect(isWorldPicture({ ...drawn, markings: [cover] })).toBe(false);
  });

  it("keeps the built-in planet and Flora, and sends nothing, while AI is off", async () => {
    const { id } = await add({ grown: true });
    expect(await settle()).toEqual({ left: 0, unresolved: 0 });
    const { planet: found, isDynamic }: PlanetDetails = await ok("GET", `/planets/${id}`);
    expect(found).not.toHaveProperty("isForming");
    expect(isDynamic).toBe(false);
    expect(flora().map(({ forming }) => forming)).toEqual([false]);
    expect(await next()).toMatchObject({ waiting: 0 });
    expect(sent).toEqual([]);
  });

  it("shows a silhouette first, then the planet and the plant that came back", async () => {
    await withClaude();
    const { id } = await add({ grown: true });
    expect(await settle()).toMatchObject({ isForming: true });
    expect(await planetOf(id)).toMatchObject({ isForming: true, name: "Forming planet" });
    const entry = flora()[0]!.id;
    expect(await ok("GET", `/journal/${entry}`)).toMatchObject({ name: "Forming Flora", home: null });
    const { tier, feature } = planetRecipe.parse(JSON.parse(app.db.select().from(planet).get()!.recipe!));
    expect(await ok("GET", "/designs")).toMatchObject({ waiting: 2 });
    await makeAll();
    const made = await planetOf(id);
    expect(made).not.toHaveProperty("isForming");
    expect(made.name).toMatch(/^World /);
    // The model never changes how rare it is or what makes it so.
    expect(made.recipe).toMatchObject({ tier, feature, drawn: { about: worldExample.about } });
    const plant: SpecimenPage = await ok("GET", `/journal/${entry}`);
    expect(plant.name).toMatch(/^Plant /);
    expect(plant.recipe).toMatchObject({ kind: "flora", drawn: { light: plantExample.light } });
    expect(sent.length).toBe(2);
  });

  it("sends what the work is and single words, and nothing the reader wrote about it", async () => {
    await withClaude();
    const { work: id } = await add();
    await ok("POST", "/notes", { kind: "quote", text: "Zeppelin quotation here", bookId: id });
    await addNotes(id, 4, "Grandmother waited by the lighthouse through the storm and the tide");
    await ok("POST", "/tagged/books", { ids: [id], name: "secretlabel" });
    await makeAll();
    const [world, plant] = [inputs().find((one) => one.isWorld)!, inputs().find((one) => !one.isWorld)!];
    expect(Object.keys(world).sort()).toEqual(["isWorld", "rarity", "remarkable", "taken", "works"]);
    expect(world.works).toHaveLength(1);
    expect(Object.keys(world.works![0]!).sort()).toEqual(["creator", "medium", "title", "words"]);
    expect(world.works![0]).toMatchObject({ title: "The Slow Harbor", creator: "A. Vale" });
    expect(world.works![0]!.words).toEqual(expect.arrayContaining(["lighthouse", "island"]));
    expect(world.works![0]!.words.every((word) => /^[a-z]+$/.test(word))).toBe(true);
    expect(plant.work).toEqual(world.works![0]);
    // Themes come from the app's own list, three at most.
    expect(plant.themes!.length).toBeGreaterThan(0);
    expect(plant.themes!.length).toBeLessThanOrEqual(3);
    // A character's name stays here, and so do Notes, quotes and tags.
    expect(JSON.stringify(sent.map(({ input }) => input))).not.toMatch(
      /porfiry|zeppelin|grandmother|waited|secretlabel/i,
    );
  });

  it("names up to five works behind one planet, and never a hidden one", async () => {
    await ok("PATCH", "/settings", { worksPerPlanet: 7 });
    await add();
    await settle();
    await withClaude();
    const works: string[] = [];
    for (let at = 1; at <= 7; at++) {
      app.testClock.advance(1000);
      works.push((await ok("POST", "/books", { title: `Work ${at}`, author: "A. Vale" })).id);
    }
    await settle();
    await ok("POST", `/books/${works[1]}/hide`);
    await makeAll();
    expect(inputs().filter((one) => one.isWorld)).toHaveLength(1);
    const { works: named } = inputs()[0]!;
    expect(named).toHaveLength(5);
    expect(named!.map(({ title }) => title)).not.toContain("Work 2");
  });

  it("sends nothing of a hidden work, and shows its built-in designs", async () => {
    await withClaude();
    const { work, id } = await add({ grown: true });
    await settle();
    await ok("POST", `/books/${work}/hide`);
    expect(app.db.select().from(planet).get()!.formingSince).toBeNull();
    expect(flora()[0]!.forming).toBe(false);
    expect(await next()).toMatchObject({ waiting: 0 });
    expect(sent).toEqual([]);
    expect((await browse("PUT", `/planets/${id}/preset`, { preset: false })).status).toBe(409);
    expect((await ok("GET", `/planets/${id}`)).isDynamic).toBe(false);
  });

  it("asks a second time only while the work is still shown", async () => {
    await withClaude();
    const { work } = await add();
    const { making, release } = await held(() => says("no"));
    await ok("POST", `/books/${work}/hide`);
    release();
    await making;
    expect(sent.length).toBe(1);
  });

  it("throws a late planet away once the reader took the preset", async () => {
    await withClaude();
    const { id } = await add();
    const { making, release } = await held(() => says(worldReply()));
    await ok("PUT", `/planets/${id}/preset`, { preset: true });
    const { recipe } = await planetOf(id);
    release();
    await making;
    expect(await planetOf(id)).toMatchObject({ recipe });
    expect(recipe!.drawn).toBeUndefined();
  });

  it("throws a late planet away once the reader chose another look", async () => {
    await withClaude();
    const { id } = await add();
    const { making, release } = await held(() => says(worldReply()));
    const { recipe } = await ok("POST", `/planets/${id}/draft`, { mode: "any" });
    await ok("PUT", `/planets/${id}`, { recipe });
    release();
    await making;
    expect((await planetOf(id)).recipe).toMatchObject({ grain: recipe.grain });
    expect((await planetOf(id)).recipe!.drawn).toBeUndefined();
  });

  it.each([
    ["sound", worldReply],
    ["broken", () => "no"],
  ])("lets a %s reply to an earlier request change nothing about a later one", async (_, answer) => {
    await withClaude();
    const { id } = await add();
    const { making, release } = await held(() => says(answer()));
    const { recipe } = await ok("POST", `/planets/${id}/draft`, { mode: "any" });
    await ok("PUT", `/planets/${id}`, { recipe });
    app.testClock.advance(1000);
    await ok("PUT", `/planets/${id}/preset`, { preset: false });
    release();
    await making;
    const found = await planetOf(id);
    expect(found).toMatchObject({ isForming: true, recipe: { grain: recipe.grain, tier: recipe.tier } });
    expect(found.recipe!.drawn).toBeUndefined();
    reply = fitting;
    await makeAll();
    expect((await planetOf(id)).recipe).toMatchObject({ grain: recipe.grain, drawn: {} });
  });

  it("leaves nothing waiting on a hidden work that another was merged into", async () => {
    await withClaude();
    const { work: hidden } = await add();
    const { id: open } = await ok("POST", "/books", { title: "Slow Harbor", author: "A. Vale" });
    await addNotes(open);
    await ok("POST", `/books/${hidden}/hide`);
    await settle();
    expect(flora().map(({ forming }) => forming)).toEqual([true]);
    const [into, from] = [await ok("GET", `/books/${hidden}`), await ok("GET", `/books/${open}`)];
    await ok("POST", `/books/${hidden}/merge`, {
      from: open,
      baseRevision: into.revision,
      fromRevision: from.revision,
    });
    expect(flora().map(({ forming }) => forming)).toEqual([false]);
    await ok("POST", `/books/${hidden}/unhide`);
    expect(await next()).toMatchObject({ waiting: 0 });
    expect(sent).toEqual([]);
  });

  it("names no design of a work that was hidden before the second request", async () => {
    await withClaude();
    const { work: first } = await add();
    await makeAll();
    app.testClock.advance(1000);
    await ok("PATCH", "/settings", { worksPerPlanet: 1 });
    await add({ title: "Another" });
    const { making, release } = await held(() => says("no"));
    expect(sent.at(-1)!.input.taken).toHaveLength(1);
    await ok("POST", `/books/${first}/hide`);
    release();
    await new Promise((done) => setTimeout(done, 50));
    release();
    await making;
    expect(sent).toHaveLength(3);
    expect(sent.at(-1)!.input.taken).toEqual([]);
  });

  it("shows built-in Flora when the reader stops waiting, and leaves the planet in line", async () => {
    await withClaude();
    await add({ grown: true });
    await settle();
    await ok("PUT", `/journal/${flora()[0]!.id}/preset`, { preset: true });
    expect(flora()[0]!.forming).toBe(false);
    await makeAll();
    expect(inputs().map((one) => one.isWorld)).toEqual([true]);
  });

  it("changes finished Flora to a preset and back to a new design, and asks nothing about a hidden work", async () => {
    await withClaude();
    const { work } = await add({ grown: true });
    await makeAll();
    const { id: plant, name, tier } = flora()[0]!;
    const choose = (preset: boolean) => browse("PUT", `/journal/${plant}/preset`, { preset });
    expect((await choose(true)).status).toBe(200);
    expect(flora()[0]).toMatchObject({ tier, forming: false });
    expect(flora()[0]!.name).not.toBe(name);
    expect(flora()[0]!.recipe).not.toContain("drawn");
    await choose(false);
    expect(flora()[0]!.forming).toBe(true);
    await makeAll();
    expect(flora()[0]!.recipe).toContain("drawn");
    await ok("POST", `/books/${work}/hide`);
    expect((await choose(false)).body.error.code).toBe("source_gone");
    expect(flora()[0]!.forming).toBe(false);
  });

  it("makes a new design for a planet on request, and keeps the old one when that fails", async () => {
    await withClaude();
    const { id } = await add();
    await makeAll();
    const { recipe } = await planetOf(id);
    reply = () => says("no");
    await ok("PUT", `/planets/${id}/preset`, { preset: false });
    expect(await planetOf(id)).toMatchObject({ isForming: true });
    await makeAll();
    expect(await planetOf(id)).toMatchObject({ recipe });
    reply = fitting;
    await ok("PUT", `/planets/${id}/preset`, { preset: false });
    await makeAll();
    expect((await planetOf(id)).recipe!.drawn!.name).not.toBe(recipe!.drawn!.name);
    // It is told which name it had, so it gets another.
    expect(sent.at(-1)!.input.taken).toEqual([recipe!.drawn!.name]);
  });

  it("never names two planets alike", async () => {
    await withClaude();
    const { id: first } = await add();
    await makeAll();
    const { name } = (await planetOf(first)).recipe!.drawn!;
    app.testClock.advance(1000);
    await ok("PATCH", "/settings", { worksPerPlanet: 1 });
    const { id: second } = await add({ title: "Another" });
    const replies = [{ ...worldExample, name: name.toUpperCase() }, worldReply()];
    reply = () => says(replies.shift());
    await makeAll();
    expect((await planetOf(second)).recipe!.drawn!.name).not.toBe(name.toUpperCase());
    expect(replies).toEqual([]);
  });

  it("shares one line and one limit with Fauna, newest first", async () => {
    await withClaude();
    await designs({ hourly: 2 });
    await add({ grown: true });
    await settle();
    app.testClock.advance(1000);
    await unlock();
    await next();
    expect(sent[0]!.input.title).toBe("Chess with My Father");
    await next();
    expect(await next()).toMatchObject({ waiting: 1, sent: 2, hold: { why: "limit" } });
    expect(sent.length).toBe(2);
  });

  it("leaves planets and Flora from before as they were", async () => {
    const { id } = await add({ grown: true });
    await settle();
    const before = await planetOf(id);
    await withClaude();
    await settle();
    expect(await next()).toMatchObject({ waiting: 0 });
    expect(await planetOf(id)).toEqual(before);
    expect(sent).toEqual([]);
  });

  it("turns what waits into presets when the reader chooses them", async () => {
    await withClaude();
    const { id } = await add({ grown: true });
    await settle();
    await designs({ mode: "preset" });
    await settle();
    expect(await planetOf(id)).not.toHaveProperty("isForming");
    expect(flora()[0]!.forming).toBe(false);
    expect((await browse("PUT", `/planets/${id}/preset`, { preset: false })).status).toBe(409);
    expect(sent).toEqual([]);
  });

  it("finds the few planets that wait by the small index", async () => {
    const plan = app.db.all(
      sql`explain query plan select id from planet where owner_id = 'x' and forming_since is not null order by forming_since desc`,
    );
    expect(JSON.stringify(plan)).toContain("planet_forming");
  });
});
