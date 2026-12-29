import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findRepeated } from "@/features/words/shared/repetition";
import { cleanWord, wordForms } from "@/features/words/shared/words";
import { browserFor, openTestApp, removeTemporaryRoots, type TestApp } from "./support/library";

let app: TestApp;
let folder: string;
beforeEach(() => {
  app = openTestApp();
  folder = fs.mkdtempSync(path.join(os.tmpdir(), "essaynauts-words-"));
  const words = {
    gate: "entrance",
    go: "move",
    run: "sprint",
    stop: "halt",
    // Longer than two reads of the file.
    open: "unshut ".repeat(3000).trim(),
    été: "summer",
    zeal: "ardor",
  };
  const lines = Object.entries(words)
    .map(([word, same]) => [Buffer.from(word), JSON.stringify([["v", "A meaning", [same], [], []]])] as const)
    .sort(([one], [two]) => Buffer.compare(one, two));
  fs.writeFileSync(
    path.join(folder, "words.txt"),
    lines.map(([word, senses]) => `${word.toString()}\t${senses}\n`).join(""),
  );
  process.env.ESSAYNAUTS_WORDS = path.join(folder, "words.txt");
});
afterEach(() => {
  delete process.env.ESSAYNAUTS_WORDS;
  fs.rmSync(folder, { recursive: true });
  app.close();
});
afterAll(removeTemporaryRoots);

describe("SIDE-02 looking a word up", () => {
  const ask = (word: string) => browserFor(app)("POST", "/words", { word });

  it.each([
    ["gate", "gate"],
    ["open", "open"],
    ["Gates,", "gate"],
    ["“Running”", "run"],
    ["stopped", "stop"],
    ["e\u0301te\u0301", "été"],
    ["zeal’s", "zeal"],
    ["lantern", null],
    ["aaa", null],
    ["zzz", null],
  ])("finds %s as %s", async (asked, word) => {
    expect((await ask(asked)).body).toMatchObject({ word });
  });

  it("explains an empty selection and a missing list", async () => {
    expect((await ask("…")).status).toBe(400);
    process.env.ESSAYNAUTS_WORDS = path.join(folder, "none.txt");
    const reply = await ask("gate");
    expect(reply.status).toBe(503);
    expect(reply.body.message ?? reply.text).toContain("dictionary is missing");
  });

  it("keeps inner marks and offers the word itself first", () => {
    expect(cleanWord(" Mother-in-law’s! ")).toBe("mother-in-law's");
    expect(wordForms("bus")[0]).toBe("bus");
    expect(wordForms("glass")).not.toContain("glas");
  });
});

describe("SIDE-02 repeated words", () => {
  const found = (text: string) =>
    findRepeated([{ text, start: 10 }]).map(({ word, kind, places }) => [
      word,
      kind,
      places.map((place) => text.slice(place.start - 10, place.end - 10)),
    ]);

  it("finds slips and close repeats, whatever the case, and ignores small words", () => {
    expect(found("The gate was the the only gate. Gate!")).toEqual([
      ["the", "double", ["the", "the"]],
      ["gate", "close", ["gate", "gate", "Gate"]],
    ]);
    expect(found("No, no. He had to go, and she had to go.")).toEqual([]);
    expect(found("Été après été")).toEqual([["été", "close", ["Été", "été"]]]);
  });

  it("leaves distant repeats and other paragraphs alone", () => {
    const filler = Array.from({ length: 45 }, (_, index) => `w${index}`).join(" ");
    expect(found(`lantern ${filler} lantern`)).toEqual([]);
    expect(
      findRepeated([
        { text: "lantern", start: 0 },
        { text: "lantern", start: 20 },
      ]),
    ).toEqual([]);
  });
});

describe("the word list", () => {
  it("is sorted for searching and carries its terms", async () => {
    const { thesaurusLines, wordnetLicense } = await import("../../scripts/words.mjs");
    const lines = thesaurusLines() as string[];
    const keys = lines.map((line) => Buffer.from(line.slice(0, line.indexOf("\t"))));
    expect(keys.every((key, index) => !index || Buffer.compare(keys[index - 1]!, key) < 0)).toBe(true);
    expect(lines.find((line) => line.startsWith("tenderness\t"))).toContain("affection");
    expect(wordnetLicense()).toContain("Permission to use, copy, modify and distribute");
  });
});
