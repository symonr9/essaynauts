import { datedIn, latestDay, withoutDated } from "@/features/note-import/shared/dated";
import { labelOf } from "@/features/note-import/shared/labels";
import {
  creditOf,
  isCopied,
  isPerson,
  isVerse,
  linkIn,
  namedIn,
  passageOf,
  withoutMarks,
} from "@/features/note-import/shared/marks";
import { sortPlainly } from "@/features/note-import/shared/plain";
import { faultsOf, makeNotes, sortRules } from "@/features/note-import/shared/sorting";
import { divide, isFromMany, nameFrom, type PastedSource } from "@/features/note-import/shared/sources";
import { questionsAbout, settleSources, withShows } from "@/features/note-import/shared/source-questions";

const RULES = { lowerHeading: "context" as const, bullets: "each" as const, nested: 3, nestedWords: 60 };
const FULL = sortRules.parse({});
type Input = Parameters<typeof sortPlainly>[1];
/** Sort without a model, and check it against the same contract as a reply of one. */
function sorted(text: string, more: Partial<Input> = {}) {
  const lines = text.split("\n");
  const reply = sortPlainly(lines, { rules: RULES, ...more });
  expect(faultsOf(lines, reply, { rules: FULL, known: { works: [], tags: [] } })).toEqual([]);
  return { reply, notes: makeNotes(lines, reply) };
}
const long = (start: string) =>
  `${start} ${"and the lamp was lit again before the ships came in ".repeat(5).trim()}.`;

describe("NF-17 marks around a passage", () => {
  it.each([
    ["Ada Example", true],
    ["Mara von Example", true],
    ["C.S. Sample", true],
    ["Dr. Ellen Sample", true],
    ["Ada", true],
    ["The Quiet Harbor", false],
    ["EX", false],
    ["Consolation", false],
    ["Letters Home", false],
    ["ada example", false],
    ["Ada went home", false],
  ])("takes %j for a person: %s", (words, is) => expect(isPerson(words)).toBe(is));

  it.each([
    "John 3:16",
    "(1 Cor. 13:4-7)",
    "Psalm 23",
    "Rom 8:28, 31",
    "2 Tim 1:7 (NIV)",
    "John 3:16; Mark 2:4",
  ])("reads %j as a place in the Bible", (words) => expect(isVerse(words)).toBe(true));
  it.each(["Job is hard", "Mark 12 boxes as done", "John Example", "Ruth"])(
    "does not take %j for one",
    (words) => expect(isVerse(words)).toBe(false),
  );

  it("reads who said a passage before or after it", () => {
    expect(passageOf("*Salt keeps.* - Ada Example")).toMatchObject({
      ...{ words: "*Salt keeps.*".slice(1, -1), isItalic: true, before: "" },
      credit: { person: "Ada Example", hasMore: false },
    });
    expect(passageOf("Ada Example: “Salt keeps.”")).toMatchObject({
      before: "Ada Example",
      words: "“Salt keeps.”",
    });
    expect(passageOf("- *Salt keeps.* ~Ada")).toMatchObject({ credit: { person: "Ada" } });
    expect(passageOf("*Salt keeps* (John 3:16)")).toMatchObject({ credit: { verse: "John 3:16" } });
  });

  it.each([
    "I think *salt* keeps what it touches",
    "She said “no” and he said “yes”",
    "The keeper wrote: “no ships today”",
    "2 * 3 * 4",
    "snake_case and other_words",
    "* a bullet with a star",
    "**Bold words**",
    "",
  ])("leaves %j to the reader", (line) => expect(passageOf(line)).toBeNull());

  it("takes the marks away and nothing else", () => {
    expect(withoutMarks("*Salt keeps.*")).toBe("Salt keeps.");
    expect(withoutMarks("- **Salt** keeps.")).toBe("- Salt keeps.");
    expect(withoutMarks("Ada: *Salt keeps.*")).toBe("Ada: Salt keeps.");
    for (const line of ["I think *salt* keeps", "2 * 3 * 4", "* a bullet", "a_b_c"])
      expect(withoutMarks(line)).toBe(line);
  });

  it("reads a credit only with its mark", () => {
    expect(creditOf("~ Ada Example")).toMatchObject({ person: "Ada Example" });
    expect(creditOf("- Ada Example, The Quiet Harbor")).toMatchObject({
      person: "Ada Example",
      hasMore: true,
    });
    expect(creditOf("Ada Example")).toBeNull();
    expect(creditOf("- buy lamp oil")).toBeNull();
  });

  it.each([
    ["The Quiet Harbor, Ada Example", "The Quiet Harbor", "Ada Example"],
    ["Ada Example: The Quiet Harbor", "The Quiet Harbor", "Ada Example"],
    ["The Quiet Harbor by Ada Example", "The Quiet Harbor", "Ada Example"],
    ["The Quiet Harbor - Ada Example", "The Quiet Harbor", "Ada Example"],
    ["Ada Example - The Quiet Harbor", "The Quiet Harbor", "Ada Example"],
    ["the quiet harbor - ada example", "the quiet harbor", "ada example"],
    ["the quiet harbor, dr. ada example", "the quiet harbor", "dr. ada example"],
    ["The Quiet Harbor, AE", "The Quiet Harbor", "AE"],
    ["Salt, Stone, and Water, Ada Example", "Salt, Stone, and Water", "Ada Example"],
  ])("reads a title and a person in %j", (words, title, person) =>
    expect(namedIn(words)).toEqual({ title, person }),
  );
  it.each([
    "Lion, Witch, and Wardrobe",
    "The Long Watch - TLS",
    "Buy bread, milk",
    "buy bread, lamp oil",
    "Psalm Reading, NIV",
    "Chapter 3",
  ])("finds no person in %j", (words) => expect(namedIn(words)).toBeNull());

  it("reads “Quote by” with a name", () => {
    expect(labelOf("quote by Ada Example: Salt keeps.")).toMatchObject({
      ...{ label: "quote", person: "Ada Example", words: "Salt keeps." },
    });
    expect(labelOf("Quote by [name]")?.person).toBeUndefined();
  });

  it("notices a copied page of the Bible by its numbers", () => {
    const words = "And there was a word that is long enough to go on for a while";
    expect(isCopied(`1 ${words}. 2 ${words}. 3 ${words}.`)).toBe(true);
    expect(isCopied(`${words}. ${words}. In 1931 There were 3 Ships`)).toBe(false);
    expect(isCopied("1 A 2 B 3 C")).toBe(false);
  });
  it("finds a link", () => expect(linkIn("see https://example.org/a.")).toBe("https://example.org/a"));
  it("takes a line of many marks in a moment", () => {
    const before = performance.now();
    for (const line of [
      "*".repeat(50_000),
      "“".repeat(50_000),
      "a ".repeat(50_000),
      `${"A, ".repeat(30_000)}b`,
      "- ".repeat(50_000),
    ]) {
      passageOf(line);
      withoutMarks(line);
      namedIn(line);
      isCopied(line);
      labelOf(line);
      creditOf(line);
    }
    expect(performance.now() - before).toBeLessThan(1500);
  });
});

describe("NF-17 quotes and speakers without a model", () => {
  it("makes slanted lines Quotes and keeps their speaker", () => {
    const { notes } = sorted(
      "*Salt keeps what it touches.* - Ada Example\n\nBo Sample: *Nothing arrives on time.*\n\nConsolation: *The tide returns.*\n\nBo Sample: we talked about lamps",
    );
    expect(notes.map(({ kind, text, speaker, comment }) => [kind, text, speaker, comment])).toEqual([
      ["quote", "Salt keeps what it touches.", "Ada Example", ""],
      ["quote", "Nothing arrives on time.", "Bo Sample", ""],
      ["quote", "The tide returns.", "", "Consolation"],
      ["thought", "Bo Sample: we talked about lamps", "", ""],
    ]);
  });
  it("reads a credit and a place in the Bible on the line below", () => {
    const { notes } = sorted(
      "“Salt keeps.”\n~ Ada Example\n\n*The light shines.*\nJohn 1:5\n\n“One.”\n- Bo Sample, The Slow Tide",
    );
    expect(notes.map(({ text, speaker, comment }) => [text, speaker, comment])).toEqual([
      ["“Salt keeps.”", "Ada Example", ""],
      ["The light shines.", "", "Context: John 1:5"],
      ["“One.”", "Bo Sample", "- Bo Sample, The Slow Tide"],
    ]);
  });
  it("takes a label with a name", () => {
    const { notes } = sorted("Quote by Ada Example: Salt keeps.\n\nQuote by Bo Sample\nLamps need oil.");
    expect(notes.map(({ kind, text, speaker }) => [kind, text, speaker])).toEqual([
      ["quote", "Salt keeps.", "Ada Example"],
      ["quote", "Lamps need oil.", "Bo Sample"],
    ]);
  });
  it("keeps every word when a passage is only partly slanted", () => {
    const { notes } = sorted("I keep thinking of *lamps* and ships.");
    expect(notes).toMatchObject([{ kind: "thought", text: "I keep thinking of *lamps* and ships." }]);
  });
});

describe("NF-18 smaller bullets", () => {
  it("keeps a few short ones with the line above", () => {
    const { notes } = sorted("- Endings are hard.\n  - The boat leaves.\n  - Nobody waves.");
    expect(notes.map(({ text }) => text)).toEqual(["Endings are hard.\n- The boat leaves.\n- Nobody waves."]);
  });
  it("makes long ones Notes of their own under the line above", () => {
    const { notes } = sorted(`- Endings are hard.\n  - ${long("First")}\n  - ${long("Second")}`);
    expect(notes.map(({ text, under }) => [text.split(" ")[0], under?.text])).toEqual([
      ["Endings", undefined],
      ["First", "Endings are hard."],
      ["Second", "Endings are hard."],
    ]);
  });
  it("makes no Note of a line that only names the others", () => {
    const { reply, notes } = sorted(`- Endings\n  - ${long("First")}\n  - ${long("Second")}`);
    expect(notes.map(({ under }) => under)).toEqual([
      { line: 1, text: "Endings" },
      { line: 1, text: "Endings" },
    ]);
    expect(reply.notes.every(({ flags }) => flags.includes("check_parts"))).toBe(true);
  });
  it("follows the reader's own limits", () => {
    const text = "- Endings are hard.\n  - One.\n  - Two.";
    expect(sorted(text, { rules: { ...RULES, nested: 1 } }).notes).toHaveLength(3);
    expect(sorted(text, { rules: { ...RULES, bullets: "together" } }).notes).toHaveLength(1);
  });
  it("makes a slanted one below the reader's words a Quote of its own", () => {
    const { notes } = sorted("- I love how she ends it.\n  - *The boat leaves.*");
    expect(notes.map(({ kind, text, under }) => [kind, text, under?.text])).toEqual([
      ["thought", "I love how she ends it.", undefined],
      ["quote", "The boat leaves.", "I love how she ends it."],
    ]);
  });
  it("adds a remark below a Quote to it", () => {
    const { notes } = sorted("- *The boat leaves.*\n  - I love this ending.");
    expect(notes).toMatchObject([
      { kind: "quote", text: "The boat leaves.", comment: "- I love this ending." },
    ]);
  });
});

describe("NF-19 numbered thoughts with a day", () => {
  const today = "2026-12-30";
  const text =
    "Thought 7\n12/28/26\n\nThe tide is early.\n\n*It* knows.\n\nThought 8\n11/6/2026\n\nLamps.\nMore lamps.\n\n# The Quiet Harbor\n\nA note.";
  it("keeps each whole, with its day", () => {
    expect(datedIn(text.split("\n"), today)).toEqual([
      { start: 1, end: 6, number: 7, day: "2026-12-28" },
      { start: 8, end: 12, number: 8, day: "2026-11-06" },
    ]);
    const rest = withoutDated(text.split("\n"), datedIn(text.split("\n"), today));
    expect(rest).toHaveLength(text.split("\n").length);
    expect(rest.join("\n").trim()).toBe("# The Quiet Harbor\n\nA note.");
  });
  it.each([
    ["31/12/2025", "2025-12-31"],
    ["12/31/2026", null],
    ["2/30/2025", null],
    ["13/13/2025", null],
  ])("reads the day %s as %s", (day, read) =>
    expect(datedIn([`Thought 1`, day, "Words."], today)[0]?.day).toBe(read),
  );
  it("does not take one numbered line without a day for a thought like this", () => {
    expect(datedIn(["Thought 1", "", "Words."], today)).toEqual([]);
    expect(datedIn(["Thought 1 is that lamps burn", "1/2/2025"], today)).toEqual([]);
  });
  it("allows for a reader whose day is ahead", () =>
    expect(latestDay("2026-12-30T23:00:00.000Z")).toBe("2026-12-31"));
  it("is one source beside others", () => {
    expect(divide(text)).toHaveLength(2);
    expect(nameFrom(divide(text)[0]!)).toMatchObject({ title: "Numbered thoughts", medium: null });
    expect(isFromMany(text)).toBe(false);
  });
});

describe("NF-20 finding sources", () => {
  it.each([
    ["The Quiet Harbor, Ada Example\nA note.", "The Quiet Harbor", "Ada Example"],
    ["Ada Example: The Quiet Harbor\nA note.", "The Quiet Harbor", "Ada Example"],
    ["The Quiet Harbor\nAda Example\n\nA note.", "The Quiet Harbor", "Ada Example"],
  ])("names %j", (text, title, person) =>
    expect(nameFrom(text)).toMatchObject({ title, person, medium: "book" }),
  );
  it("takes a link for an article", () => {
    expect(nameFrom("Why Lamps Matter\nhttps://example.org/lamps\n\nA note.")).toMatchObject({
      ...{ title: "Why Lamps Matter", medium: "article", url: "https://example.org/lamps" },
    });
  });
  it("asks before it links a title that nothing marks", () => {
    const { reply, notes } = sorted(
      "The Quiet Harbor, Ada Example\n\nSalt keeps what it touches.\n\nLamps need oil.",
    );
    expect(reply.works).toMatchObject([
      { title: { text: "The Quiet Harbor" }, author: { text: "Ada Example" } },
    ]);
    expect(notes).toHaveLength(2);
    expect(notes.every(({ flags }) => flags.includes("check_work"))).toBe(true);
  });

  const source = (id: string, more: Partial<PastedSource>): PastedSource => ({
    ...{ id, title: "", person: "", show: "", medium: "talk", kind: "podcast", text: "", isOut: false },
    ...more,
  });
  it("gathers the episodes of a podcast and asks whether two names are one", () => {
    const found = withShows([
      source("a", { title: "The Long Watch", person: "TLS" }),
      source("b", { title: "Storm Signals, The Long Shore" }),
      source("c", { title: "Letters Home", person: "TLS" }),
      source("d", { title: "The Quiet Harbor", person: "Ada Example" }),
    ]);
    expect(found.map(({ title, show }) => [title, show])).toEqual([
      ["The Long Watch", "TLS"],
      ["Storm Signals", "The Long Shore"],
      ["Letters Home", "TLS"],
      ["The Quiet Harbor", ""],
    ]);
    const asked = questionsAbout(found)!;
    expect(asked.questions).toMatchObject([
      { type: "show", notes: ["a", "b", "c"], name: "The Long Shore", answer: "yes" },
    ]);
    expect(settleSources(found, asked).map(({ show }) => show)).toEqual([
      ...["The Long Shore", "The Long Shore", "The Long Shore", ""],
    ]);
    const except = { ...asked, questions: [{ ...asked.questions[0]!, except: ["a"] }] };
    expect(settleSources(found, except)[0]!.show).toBe("TLS");
  });
  it("asks about two spellings of a person, and not about two people", () => {
    const people = (...names: string[]) =>
      questionsAbout(names.map((person, index) => source(String(index), { title: `Talk ${index}`, person })));
    expect(people("Caitlyn Example", "Kaitlyn Example", "Kaitlyn Example")?.questions).toMatchObject([
      { type: "person", name: "Kaitlyn Example" },
    ]);
    expect(people("Ann Lee", "Dan Lee")).toBeNull();
    expect(people("Ada Example", "Bo Sample")).toBeNull();
  });
  it("asks what a heading above others is", () => {
    const all = [
      source("a", { title: "Evening Talks", text: "# Evening Talks\n## On patience\nWait." }),
      source("b", { title: "On salt", text: "## On salt\nKeep." }),
    ];
    const asked = questionsAbout(all)!;
    expect(asked.questions).toMatchObject([{ type: "part", notes: ["a", "b"], name: "Evening Talks" }]);
    expect(settleSources(all, asked).map(({ title }) => title)).toEqual(["On patience", "On salt"]);
    const one = { ...asked, questions: [{ ...asked.questions[0]!, answer: "one" }] };
    expect(settleSources(all, one)).toMatchObject([
      { title: "Evening Talks", text: "# Evening Talks\n## On patience\nWait.\n\n## On salt\nKeep." },
    ]);
  });
  it("asks what passages without a mark are", () => {
    const line = "The lamp is lit for the ship that is late.";
    const all = [
      source("a", { title: "A", text: `A\n${line}\n${line}` }),
      source("b", { title: "B", text: `B\n> ${line}` }),
    ];
    const asked = questionsAbout(all)!;
    expect(asked.questions).toMatchObject([{ type: "unmarked", notes: ["a"], answer: "thought" }]);
    const quotes = { ...asked, questions: [{ ...asked.questions[0]!, answer: "quote" }] };
    expect(settleSources(all, quotes).map(({ unmarked }) => unmarked)).toEqual(["quote", undefined]);
    expect(sorted(line, { unmarked: "quote" }).notes).toMatchObject([{ kind: "quote" }]);
  });
});
