import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { emptyDocument } from "@/features/essays/shared/document";
import { readCandidates } from "@/features/words/server/keywords";
import { shapeFrom } from "@/features/worlds/shared/fauna";
import { type Candidate, type Keyword, pickKeywords } from "@/features/worlds/shared/keywords";
import { chooseLook, oddity, reasonsFor } from "@/features/worlds/shared/menagerie/choose";
import {
  BODIES,
  CREATURE_KEYS,
  CREATURES,
  describeHabitat,
  describeLook,
  drawHabitat,
  drawLook,
  HEADS,
  keyOf,
  LAST_INK,
  type Look,
  NATURAL,
  paletteOf,
} from "@/features/worlds/shared/menagerie/creatures";
import {
  IDEA_WORDS,
  IDEAS,
  ITEM_KEYS,
  ITEM_WORDS,
  PATTERN_WORDS,
  PATTERNS,
  PLACE_KEYS,
  PLACE_WORDS,
} from "@/features/worlds/shared/menagerie/words";
import { makeFauna, makeKeywordFauna, signatureOf, specimenRecipe } from "@/features/worlds/shared/specimens";
import { BALANCED, readTuning, tint, type Tuning } from "@/features/worlds/shared/tuning";
import { MOTIF_KEYS, type MotifKey } from "@/features/worlds/shared/motifs";
import { random } from "@/features/worlds/shared/random";
import type { SpecimenPage } from "@/features/worlds/shared/worlds";
import { creature, specimen } from "@/server/db/schema";
import { browserFor, openTestApp, removeTemporaryRoots, type TestApp } from "./support/library";

const plain: Look = {
  v: 1,
  body: "otter",
  head: null,
  item: null,
  beside: null,
  place: null,
  pattern: null,
  ideas: ["trust"],
  color: 50,
};
const words = (text: string): Keyword[] =>
  text.split(" ").map((word, at) => ({ word, kind: "noun", weight: 50 - at }));
const natural: Tuning = { ...BALANCED, fantasy: 0 };
const dream: Tuning = { ...BALANCED, fantasy: 90 };
const seeds = Array.from({ length: 200 }, (_, at) => `seed ${at}`);
/** Every mix of a body with a head of another idea or its own. */
const mixes = BODIES.flatMap((body) =>
  HEADS.filter((head) => head !== body).map((head) => ({ ...plain, body: keyOf(body), head: keyOf(head) })),
);

let folder: string;
beforeAll(async () => {
  const { keywordLines } = await import("../../scripts/words.mjs");
  folder = fs.mkdtempSync(path.join(os.tmpdir(), "essaynauts-keywords-"));
  fs.writeFileSync(path.join(folder, "keywords.txt"), `${(keywordLines() as string[]).join("\n")}\n`);
});
beforeEach(() => {
  process.env.ESSAYNAUTS_KEYWORDS = path.join(folder, "keywords.txt");
});
afterAll(() => {
  delete process.env.ESSAYNAUTS_KEYWORDS;
  fs.rmSync(folder, { recursive: true });
  removeTemporaryRoots();
});

describe("BW-33 the drawings", () => {
  it("has a large set of creatures that all look different", () => {
    expect(CREATURE_KEYS.length).toBe(249);
    expect(NATURAL.length).toBe(137);
    expect(mixes.length).toBeGreaterThan(7000);
    const painted = CREATURE_KEYS.map((body) => {
      const look = { ...plain, body };
      const palette = paletteOf(look, tint);
      return [...drawLook(look).data].map((ink) => (ink ? palette[ink - 1] : "")).join();
    });
    expect(new Set(painted).size).toBe(painted.length);
    for (const idea of IDEAS) {
      const own = NATURAL.filter((one) => one.idea === idea);
      expect(own.length).toBeGreaterThan(5);
      expect(HEADS.some((head) => head.idea === idea)).toBe(true);
      expect(BODIES.some((body) => body.idea === idea)).toBe(true);
    }
  });

  it("draws each one the same way as when it was found", () => {
    const hash = createHash("sha256");
    for (const body of CREATURE_KEYS) hash.update(drawLook({ ...plain, body }).data);
    for (const mix of mixes.filter((_, at) => at % 23 === 0)) hash.update(drawLook(mix).data);
    for (const [at, item] of ITEM_KEYS.entries())
      hash.update(drawLook({ ...plain, item, pattern: PATTERNS[at % PATTERNS.length]! }).data);
    for (const place of PLACE_KEYS)
      hash.update(drawHabitat({ ...plain, place, beside: "lamp" }, tint).raster.data);
    expect(hash.digest("hex")).toMatchSnapshot();
  });

  it("uses only its own palette, in both poses and where it lives", () => {
    const looks: Look[] = [
      ...CREATURE_KEYS.map((body, at) => ({
        ...plain,
        body,
        item: ITEM_KEYS[at % ITEM_KEYS.length]!,
        beside: ITEM_KEYS[(at + 5) % ITEM_KEYS.length]!,
        place: PLACE_KEYS[at % PLACE_KEYS.length]!,
        pattern: PATTERNS[at % PATTERNS.length]!,
      })),
      ...mixes.filter((_, at) => at % 41 === 0),
    ];
    for (const look of looks) {
      const palette = paletteOf(look, tint);
      expect(palette.length).toBeGreaterThanOrEqual(LAST_INK);
      expect(palette.every((hex) => /^#[0-9a-f]{6}$/.test(hex))).toBe(true);
      const used = Math.max(...drawLook(look, 0).data, ...drawLook(look, 1).data);
      expect(used).toBeLessThanOrEqual(palette.length);
      const habitat = drawHabitat(look, tint);
      expect(Math.max(...habitat.raster.data)).toBeLessThanOrEqual(habitat.palette.length);
    }
  });

  it("describes each one in a whole sentence", () => {
    for (const body of CREATURE_KEYS) {
      const look: Look = { ...plain, body, item: "bread", beside: "key", place: "sea", pattern: "spots" };
      for (const line of [describeLook(look), describeHabitat(look), describeLook({ ...plain, body })]) {
        expect(line).toMatch(/^An? [^{}]+[^ ]\.$/);
        expect(line).not.toMatch(/\ba (?!uni)[aeiou]|\ban [^aeiou]/i);
      }
    }
  });
});

describe("BW-34 choosing from keywords", () => {
  it("only lists plain words, each once in a list", () => {
    for (const list of [IDEA_WORDS, ITEM_WORDS, PLACE_WORDS, PATTERN_WORDS])
      for (const word of list.keys()) expect(word).toMatch(/^[a-z]{3,}$/);
  });

  it("follows the strongest idea, and gives an essay about an animal that animal", () => {
    for (const seed of seeds.slice(0, 50)) {
      const { look } = chooseLook(seed, 0, words("grief sea letter clock burn trust"), natural);
      expect(CREATURES.get(look.body)!.idea).toBe("grief");
      expect(look).toMatchObject({ item: "letter", beside: "clock", place: "sea", pattern: "patches" });
      const named = chooseLook(seed, 7, words("grief sea wolf"), natural);
      expect([named.look.body, named.isNamed]).toEqual(["wolf", true]);
      expect(chooseLook(seed, 0, words("puppy trust"), natural).look.body).toBe("dog");
      expect(chooseLook(seed, 0, words("wolf trust"), dream).look.body).toBe("wolf");
      expect(chooseLook(seed, 0, words("bison trust"), dream).look.body).toBe("winged-bison");
    }
  });

  it("never swaps a named animal for another one, however strange the setting", () => {
    const last = (name: string) => name.toLowerCase().split(" ").at(-1);
    const animals = NATURAL.filter(({ name }) => !name.includes(" "));
    for (const { name } of animals)
      for (const seed of seeds.slice(0, 6)) {
        const { look, isNamed } = chooseLook(seed, 0, words(`${name.toLowerCase()} trust`), dream);
        expect([last(CREATURES.get(look.body)!.name), isNamed]).toEqual([last(name), true]);
      }
    // A name inside another word is no match.
    expect(chooseLook("one", 0, words("ant trust"), dream).look.body).toBe("ant");
    expect(reasonsFor({ ...plain, body: "fox" }, ["ox", "fox"]).creature).toEqual(["fox"]);
    expect(chooseLook("one", 0, words("turtle trust"), dream).look.body).toMatch(/turtle$/);
  });

  it("leaves an animal's name alone when it is a verb or only mentioned in passing", () => {
    const [grief] = words("grief");
    const swallowed: Keyword[] = [grief!, { word: "swallow", kind: "verb", weight: 40 }];
    const griefOf = (list: Keyword[]) =>
      CREATURES.get(chooseLook("one", 0, list, natural).look.body)!.idea === "grief";
    expect(griefOf(swallowed)).toBe(true);
    const others = Array.from({ length: 12 }, (_, at): Keyword => ({
      word: `w${at}`,
      kind: "noun",
      weight: 9,
    }));
    expect(griefOf([grief!, ...others, { word: "camel", kind: "noun", weight: 1 }])).toBe(true);
    expect(
      chooseLook("one", 0, [grief!, { word: "camel", kind: "noun", weight: 9 }], natural).look.body,
    ).toBe("camel");
  });

  it("chooses the same creature for the same essay, and others on later attempts", () => {
    const essay = words("memory house travel");
    for (const tuning of [natural, dream]) {
      expect(chooseLook("one", 0, essay, tuning)).toEqual(chooseLook("one", 0, essay, tuning));
      const bodies = Array.from({ length: 8 }, (_, at) => chooseLook("one", at, essay, tuning).look.body);
      expect(new Set(bodies).size).toBeGreaterThan(4);
    }
  });

  it("keeps to real animals or leaves them, as the reader asked", () => {
    const essay = words("work memory");
    const oddOnes = (tuning: Tuning) =>
      seeds.filter((seed) => {
        const { look } = chooseLook(seed, 0, essay, tuning);
        return look.head !== null || !NATURAL.some((one) => keyOf(one) === look.body);
      }).length / seeds.length;
    expect(oddOnes(natural)).toBe(0);
    expect(oddOnes(BALANCED)).toBeGreaterThan(oddity(50) - 0.12);
    expect(oddOnes(BALANCED)).toBeLessThan(oddity(50) + 0.12);
    expect(oddOnes(dream)).toBe(1);
    const looks = seeds.map((seed) => chooseLook(seed, 0, essay, dream).look);
    expect(new Set(looks.map((look) => [look.body, look.head, look.pattern].join("/"))).size).toBeGreaterThan(
      60,
    );
  });

  it("leaves more to chance when the reader asks for a looser match", () => {
    const follows = (source: number) =>
      seeds.filter(
        (seed) => chooseLook(seed, 0, words("fear"), { ...natural, source }).look.ideas[0] === "fear",
      ).length / seeds.length;
    expect(follows(85)).toBe(1);
    expect(follows(0)).toBeLessThan(0.2);
  });

  it("says which words led to each part", () => {
    const list = ["whale", "grief", "letter", "tide", "burn", "umbrella"];
    const { look } = chooseLook("one", 0, words(list.join(" ")), natural);
    expect(reasonsFor(look, list)).toEqual({
      creature: ["whale"],
      item: ["letter"],
      place: ["whale", "tide"],
      pattern: ["burn"],
    });
  });

  it("makes a complete entry that can be saved and read back", () => {
    const home = { motif: "tide", influence: null, settled: true, plants: [], tuning: dream } as const;
    for (const seed of seeds) {
      const { recipe } = makeKeywordFauna(seed, 0, home, words("love garden machine"));
      expect(specimenRecipe.parse(JSON.parse(JSON.stringify(recipe)))).toEqual(recipe);
      expect(specimenRecipe.safeParse({ ...recipe, look: { ...recipe.look, body: "nobody" } }).success).toBe(
        false,
      );
    }
  });
});

describe("BW-34 keywords from an essay", () => {
  const candidate = (word: string, more: Partial<Candidate> = {}): Candidate => ({
    word,
    kind: "noun",
    title: 0,
    body: 1,
    common: 0,
    ...more,
  });
  const many = Array.from({ length: 900 }, (_, at) =>
    candidate(
      `w${String.fromCharCode(97 + (at % 26), 97 + (Math.floor(at / 26) % 26), 97 + (at % 7))}${"x".repeat(at % 3)}`,
      {
        kind: at % 2 ? "verb" : "noun",
      },
    ),
  );

  it("keeps more words from a longer essay, up to a limit", () => {
    const total = (wordCount: number, more: Partial<Tuning> = {}) =>
      pickKeywords(many, wordCount, { ...BALANCED, ...more }).length;
    expect([50, 500, 1000].map((count) => total(count))).toEqual([12, 40, 80]);
    expect(total(500, { keywordRate: 16 })).toBe(80);
    expect(total(100_000)).toBe(400);
  });

  it("weighs titles, ideas and verbs as the reader chose", () => {
    const first = (found: Candidate[], more: Partial<Tuning> = {}) =>
      pickKeywords(found, 500, { ...BALANCED, ...more })[0]!.word;
    const pair = [candidate("spoon", { body: 2 }), candidate("grief")];
    expect(first(pair)).toBe("grief");
    expect(first(pair, { ideaWeight: 1 })).toBe("spoon");
    const titled = [candidate("spoon", { body: 2 }), candidate("fork", { title: 1, body: 1 })];
    expect(first(titled)).toBe("fork");
    expect(first(titled, { titleWeight: 0 })).toBe("spoon");
    const verbs = (verbShare: number) =>
      pickKeywords(many, 500, { ...BALANCED, verbShare }).filter(({ kind }) => kind === "verb").length;
    expect([verbs(0), verbs(33), verbs(60)]).toEqual([0, 13, 24]);
  });

  it("finds plain nouns and verbs and skips common words", () => {
    const found = readCandidates(
      "The Mice’s Promise",
      "The wolves were hoping, and the mouse kept its promises. She broke the narrator’s teacups in 1999 while running.",
    );
    const by = new Map(found.map((one) => [one.word, one]));
    expect([...by.keys()].sort()).toEqual(
      ["break", "hope", "mouse", "promise", "run", "teacup", "wolf"].sort(),
    );
    expect(by.get("mouse")).toMatchObject({ kind: "noun", title: 1, body: 1 });
    expect(by.get("run")).toMatchObject({ kind: "verb" });
    expect(readCandidates("", "ce café était fermé")).not.toContainEqual(
      expect.objectContaining({ word: "caf" }),
    );
  });

  it("finds none without its word file", () => {
    process.env.ESSAYNAUTS_KEYWORDS = path.join(folder, "missing.txt");
    expect(readCandidates("Wolves", "A wolf.")).toEqual([]);
  });

  it("gives choices saved before these controls their usual values", () => {
    expect(readTuning({ ...BALANCED, fantasy: 5, keywordRate: undefined })).toEqual({
      ...BALANCED,
      fantasy: 5,
    });
    expect(readTuning({ keywordRate: 99 }).keywordRate).toBe(8);
  });
});

describe("BW-34 from an essay to the Field Journal", () => {
  let app: TestApp;
  let browse: ReturnType<typeof browserFor>;
  beforeEach(() => {
    app = openTestApp();
    browse = browserFor(app);
  });
  afterEach(() => app.close());
  const ok = async (method: string, url: string, body?: unknown) => {
    const reply = await browse(method, url, body);
    if (reply.status !== 200) throw new Error(`${method} ${url}: ${reply.status} ${reply.text}`);
    return reply.body;
  };
  const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  async function unlock(): Promise<string> {
    const { id } = await ok("POST", "/essays", { books: [] });
    const now = await ok("GET", `/essays/${id}`);
    await ok("PUT", `/essays/${id}`, {
      baseRevision: now.revision,
      operationId: randomUUID(),
      title: "The Wolves of Winter",
      tab: "tab-one-two",
      document: {
        ...emptyDocument(),
        content: {
          type: "doc",
          content: [
            paragraph("The wolf waits by the frozen river and mourns. ".repeat(40)),
            { type: "blockquote", content: [paragraph("An umbrella and a volcano. ".repeat(60))] },
          ],
        },
      },
      action: "unlock",
    });
    return id;
  }
  const rowOf = (essayId: string) =>
    app.db.select().from(creature).where(eq(creature.essayId, essayId)).get()!;

  it("grows a creature from the writer's words, shows them and never uses a quoted passage", async () => {
    await ok("PATCH", "/settings", { worlds: natural });
    const id = await unlock();
    const { id: found, context } = rowOf(id);
    expect(context).not.toMatch(/umbrella|volcano/);
    await ok("POST", "/worlds/settle");
    const page: SpecimenPage = await ok("GET", `/journal/${found}`);
    expect(page.keywords).toEqual(expect.arrayContaining(["wolf", "winter", "river", "mourn"]));
    expect(page.recipe).toMatchObject({ kind: "fauna", look: { body: "wolf" } });
    expect(page.name).toMatch(/Wolf$/);
  });

  it("hides the words while the essay is in Trash and removes them with it", async () => {
    const [settled, owed] = [await unlock(), await unlock()];
    await ok("POST", "/worlds/settle");
    const rows = [rowOf(settled), rowOf(owed)];
    // One whose design is still owed when its essay goes.
    app.db.delete(specimen).where(eq(specimen.id, rows[1]!.id)).run();
    for (const id of [settled, owed]) await ok("POST", `/essays/${id}/move/trash`);
    expect((await ok("GET", `/journal/${rows[0]!.id}`)).keywords).toEqual([]);
    await ok("POST", "/trash/delete", {
      items: [settled, owed].map((id) => ({ id, keepCreature: true })),
    });
    const stored = JSON.stringify([
      app.db.select().from(creature).all(),
      app.db
        .select()
        .from(specimen)
        .all()
        .map(({ recipe }) => JSON.parse(recipe).look),
    ]);
    expect(stored).not.toMatch(/keywords|frozen|river|mourn/);
    const page: SpecimenPage = await ok("GET", `/journal/${rows[0]!.id}`);
    expect(page).toMatchObject({ essay: null, keywords: [], recipe: { look: { body: expect.any(String) } } });
  });

  it.each(["still owed", "damaged"])(
    "removes the words of a creature with no design free, %s",
    async (state) => {
      await ok("PATCH", "/settings", { worlds: natural });
      const id = await unlock();
      const row = rowOf(id);
      const context = JSON.parse(row.context!) as { keywords: Keyword[]; themes: MotifKey[] };
      // Every design this creature could have is already taken.
      const roots = context.themes.slice(0, 2).map((motif) => ({ motif, from: "essay" as const }));
      const motif = roots[0]?.motif ?? random(row.seed, "motif").pick(MOTIF_KEYS);
      const bare = random(row.seed, "motif").pick(MOTIF_KEYS);
      const home = { motif, influence: null, settled: false, plants: [], roots, tuning: natural };
      const taken = new Set(
        Array.from({ length: 72 }, (_, at) =>
          signatureOf(
            state === "damaged"
              ? // Without its words it follows the earlier rules.
                makeFauna(row.seed, at, { ...home, motif: bare, roots: [] }, shapeFrom(row.seed, at, [], 0))
              : makeKeywordFauna(row.seed, at, home, context.keywords).recipe,
          ),
        ),
      );
      const { recipe } = makeKeywordFauna("other", 0, home, words("grief"));
      for (const [at, signature] of [...taken].entries())
        app.db
          .insert(specimen)
          .values({
            id: `taken-${at}`,
            ownerId: app.ownerId,
            kind: "fauna",
            tier: recipe.tier,
            name: `Taken ${at}`,
            signature,
            offers: recipe.offers,
            needs: recipe.needs,
            recipe: JSON.stringify(recipe),
            foundAt: row.unlockedAt!,
          })
          .run();
      if (state === "damaged")
        app.db.update(creature).set({ context: `{"keywords": ["mourn` }).where(eq(creature.id, row.id)).run();
      await ok("POST", `/essays/${id}/move/trash`);
      await ok("POST", "/trash/delete", { items: [{ id, keepCreature: true }] });
      const kept = app.db.select().from(creature).where(eq(creature.id, row.id)).get()!;
      expect(kept.essayId).toBeNull();
      expect(kept.context ?? "").not.toMatch(/keywords|mourn/);
      // It is still waiting, so what it needs to find a home stays.
      if (state === "still owed") expect(JSON.parse(kept.context!)).toHaveProperty("bookIds", []);
    },
  );

  it("designs a creature unlocked before keywords were kept as it did then", async () => {
    const id = await unlock();
    const row = rowOf(id);
    const { keywords, ...before } = JSON.parse(row.context!);
    expect(keywords.length).toBeGreaterThan(3);
    app.db
      .update(creature)
      .set({ context: JSON.stringify(before) })
      .where(eq(creature.id, row.id))
      .run();
    await ok("POST", "/worlds/settle");
    const page: SpecimenPage = await ok("GET", `/journal/${row.id}`);
    expect(page.recipe).toMatchObject({ kind: "fauna" });
    expect(page.recipe).not.toHaveProperty("look");
  });
});
