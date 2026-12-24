import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cleanUp, type CleanRule, type Repair } from "@/features/note-import/shared/clean-up";
import { wordList } from "@/features/words/server/thesaurus";

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "essaynauts-words-"));
beforeAll(async () => {
  const { thesaurusLines } = await import("../../scripts/words.mjs");
  fs.writeFileSync(path.join(folder, "words.txt"), `${thesaurusLines().join("\n")}\n`);
  process.env.ESSAYNAUTS_WORDS = path.join(folder, "words.txt");
});
afterAll(() => {
  delete process.env.ESSAYNAUTS_WORDS;
  fs.rmSync(folder, { recursive: true });
});

const ALL: CleanRule[] = ["lines", "hyphens", "marks", "letters"];
function clean(text: string, rules = ALL, refuse?: string) {
  const { isWord, close } = wordList();
  const repairs: Repair[] = [];
  const result = cleanUp(text, new Set(rules), isWord, (repair) => {
    repairs.push(repair);
    return repair.from !== refuse;
  });
  close();
  return { result, repairs };
}

describe("NF-17 mending scanned text", () => {
  it.each([
    ["A com-munity of interpre-tations.", "A community of interpretations."],
    ["The octo-pus was fam-ished in a natu-ral way.", "The octopus was famished in a natural way."],
    ["Un-happiness and un-selfish care.", "Unhappiness and unselfish care."],
    ["A move-\nment and a self-\naware one.", "A movement and a self-aware one."],
    ["He went\nto sea,\n“Come back.”", "He went to sea, “Come back.”"],
    ["Loved the sea.”24 Then,”3 and sea.42", "Loved the sea.” Then,” and sea."],
    ["“Come home, John.”24 It left.3", "“Come home, John.” It left."],
    ["He said “go.” 38\nNext “stay.” 51 Later", "He said “go.”\nNext “stay.” Later"],
    ["The demons.® left.ª", "The demons. left."],
    ["I's true, and I'1l say it 1s so. Id love to.", "It's true, and I'll say it is so. I'd love to."],
  ])("mends %j", (text, result) => {
    expect(clean(text).result).toBe(result);
  });

  it.each([
    "Self-awareness, re-directing, co-worker, well-known, family-like, margin-less, grown-ups and re-form. A word the list lacks, as in chap-ter.",
    "First line of verse.\nSecond line of verse,\nThird line here",
    "Buy:\n- milk\n- bread\n1. one\n2. two",
    "Version 1.5 and 3.16, in 1990. The year 2020, page 12, John 3:16 and $4.50.",
    "He was 30. 40 people came. She left at 5.",
    "I'd say his and hers. Id and ego. The 1s and 0s.",
  ])("leaves %j alone", (text) => {
    expect(clean(text)).toEqual({ result: text, repairs: [] });
  });

  it("leaves abbreviations and the first letters of words alone", () => {
    for (const text of [
      "See p.12, pp.3 and fig.3 here.",
      "Rom.8 and vol.2, no.7, Jan.5 and A.1 too.",
      "Op.27, Acts.2, Luke.4 and para.4 too.",
    ]) {
      expect(clean(text)).toEqual({ result: text, repairs: [] });
    }
  });

  it("leaves a word cut at the end of a line alone when its repair is refused", () => {
    const text = "A com-\nmunity here.";
    expect(clean(text, ["lines"], "com- ⏎ munity")).toMatchObject({ result: text, repairs: [{}] });
  });

  it("does only what was picked, and keeps what was refused", () => {
    const text = "A com-munity.24 And a temp-tation.";
    expect(clean(text, []).result).toBe(text);
    expect(clean(text, ["marks"]).result).toBe("A com-munity. And a temp-tation.");
    expect(clean(text, ["hyphens"], "temp-tation").result).toBe("A community.24 And a temp-tation.");
    expect(clean(text, ["hyphens"]).repairs[0]).toEqual({
      rule: "hyphens",
      from: "com-munity",
      to: "community",
    });
  });

  it.each([
    ["one long word", "a".repeat(300_000)],
    ["many hyphens", "ab-".repeat(100_000)],
    [
      "many different halves",
      Array.from({ length: 20_000 }, (_, n) => `ab-${n.toString(26).replace(/\d/g, "x")}q`).join(" "),
    ],
    ["many short lines", "a\n".repeat(150_000)],
    ["a first line of spaces", `${" ".repeat(250_000)}a\n${"a\n".repeat(100_000)}`],
    ["many marks", '."'.repeat(150_000)],
  ])("stays fast with %s", (_name, text) => {
    const start = performance.now();
    clean(text);
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});
