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
import {
  divide,
  isDated,
  isFromMany,
  nameFrom,
  type PastedSource,
} from "@/features/note-import/shared/sources";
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
    expect(settleSources(all, asked).map(({ title }) => title)).toEqual([
      ...["Evening Talks", "On patience", "On salt"],
    ]);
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

describe("NF-24 no word is lost or changed on the way", () => {
  /** Every line that says something is in a Note, a heading, a work or what was left out. */
  const missing = (lines: string[], reply: ReturnType<typeof sortPlainly>) => {
    const held = new Set<number>();
    const span = ({ start, end }: { start: number; end: number }) => {
      for (let line = start; line <= end; line++) held.add(line);
    };
    for (const note of reply.notes) {
      span(note);
      for (const line of [...note.comment, note.speaker?.line, note.under]) if (line) held.add(line);
    }
    reply.leftOut.forEach(span);
    for (const { line } of reply.headings) held.add(line);
    for (const { title, author } of reply.works) held.add(title.line).add(author?.line ?? title.line);
    return lines.filter((line, index) => line.trim() && !held.has(index + 1));
  };

  it("keeps a topic that stands above another topic", () => {
    const lines = ["- Endings", "  - Slow", ...["One", "Two", "Six", "Ten"].map((n) => `    - ${long(n)}`)];
    expect(missing(lines, sortPlainly(lines, { rules: RULES }))).toEqual([]);
  });

  it("holds every line of lists in lists of any shape", () => {
    let seed = 7;
    const next = (most: number) => (seed = (seed * 48271) % 2147483647) % most;
    const WORDS = [
      ...["Endings", "*Salt keeps.*", "Mara waits for it.", "*Lamps burn.* - Ada Lane"],
      ...["Bo Moor: *Oil runs out.*", "Harbor Life: *a store of salt*", "*What a f***", long("It")],
    ];
    const wordsIn = (text: string) => new Set(text.match(/[\p{L}\p{N}]+/gu));
    for (let round = 0; round < 300; round++) {
      let depth = 0;
      const lines = Array.from({ length: 3 + next(9) }, () => {
        depth = Math.min(depth + 1, next(4));
        return `${"  ".repeat(depth)}- ${WORDS[next(WORDS.length)]}`;
      });
      expect({ lines, missing: missing(lines, sortPlainly(lines, { rules: RULES })) }).toEqual({
        lines,
        missing: [],
      });
      const { notes, reply } = sorted(lines.join("\n"));
      const kept = notes.flatMap(({ text, comment, speaker, under }) => [
        text,
        comment,
        speaker,
        under?.text,
      ]);
      const other = [...reply.headings.map(({ line }) => line), ...reply.leftOut.map(({ start }) => start)];
      const all = wordsIn([...kept, ...other.map((line) => lines[line - 1])].join("\n"));
      expect({ lines, lost: [...wordsIn(lines.join("\n"))].filter((word) => !all.has(word)) }).toEqual({
        lines,
        lost: [],
      });
    }
  });

  it.each([
    ["2**10 = 1024 and 2**11 = 2048", "2**10 = 1024 and 2**11 = 2048"],
    ["f**k this and s**t", "f**k this and s**t"],
    ["**Salt** keeps **what it touches**.", "Salt keeps what it touches."],
    ["**Salt keeps", "Salt keeps"],
    ["What the f***", "What the f***"],
    ["What the f**", "What the f**"],
    ["*Salt keeps***", "Salt keeps"],
    ["- Salt keeps**", "- Salt keeps"],
  ])("reads the bold marks of %j", (line, text) => expect(withoutMarks(line)).toBe(text));

  it("keeps the link of a title that got no notes", () => {
    const lines = ["Salt roads", "https://a.example/x", "", "Harbors", "https://b.example/y", "", "My note."];
    expect(missing(lines, sortPlainly(lines, { rules: RULES }))).toEqual([]);
  });

  it("keeps the brackets of an address", () => {
    expect(linkIn("https://a.example/Salt_(chemistry)")).toBe("https://a.example/Salt_(chemistry)");
    expect(linkIn("(see https://a.example/x)")).toBe("https://a.example/x");
  });
});

describe("NF-17 whose words they are", () => {
  it.each([
    ["Ada Lane: *Salt keeps.*\nBo Moor: *Lamps burn.*"],
    ["*Salt keeps.* - Ada Lane\n*Lamps burn.* - Bo Moor"],
  ])("makes the words of two people two Quotes: %j", (text) =>
    expect(sorted(text).notes.map(({ speaker, comment }) => [speaker, comment])).toEqual([
      ["Ada Lane", ""],
      ["Bo Moor", ""],
    ]),
  );
  it("keeps a passage of several lines with one name whole", () => {
    expect(sorted("*Salt keeps,*\n*lamps burn.* - Ada Lane").notes).toMatchObject([{ speaker: "Ada Lane" }]);
    expect(sorted("Ada Lane: *Salt keeps,*\n*lamps burn.*").notes).toMatchObject([{ speaker: "Ada Lane" }]);
  });
  it("makes a smaller bullet with another name a Quote of its own", () => {
    expect(
      sorted("- *Salt keeps.* - Ada Lane\n  - *Lamps burn.* - Bo Moor").notes.map(({ speaker }) => speaker),
    ).toEqual(["Ada Lane", "Bo Moor"]);
  });
  it("does not take a label or the next bullet for a name", () => {
    expect(sorted("Definition: *a store of salt*").notes[0]!.speaker).toBe("");
    const { notes } = sorted("*The salt keeps the lamp.*\n- Main Idea\n- Courage");
    expect(notes[0]!.speaker).toBe("");
  });
  it("says when a name was only guessed", () => {
    expect(sorted("Harbor Life: *a store of salt*").notes[0]!.flags).toContain("check_speaker");
  });
});

describe("NF-19 days and numbers", () => {
  const days = (text: string) => datedIn(text.split("\n"), "2026-01-01").map(({ day }) => day);
  it("reads the days of a file in one order", () => {
    expect(days("Thought 1\n13.04.2023\na\nThought 2\n04.05.2023\nb")).toEqual(["2023-04-13", "2023-05-04"]);
    expect(days("Thought 1\n4/13/2023\na\nThought 2\n4/5/2023\nb")).toEqual(["2023-04-13", "2023-04-05"]);
  });
  it("stays one source, so that each is known by the others", () => {
    const parts = divide(
      "Thought 1\n13/4/2023\na\n\nThought 2\n5/6/2023\nb\n\n# Later\n\nThought 3\nprivate words\n\n# Last\nThought 4\n4/5/2023\nd",
    );
    const [thoughts, ...rest] = [parts.find(isDated)!, ...parts.filter((part) => !isDated(part))];
    expect(rest.join("\n")).not.toMatch(/private|Thought/);
    expect(days(thoughts)).toEqual(["2023-04-13", "2023-06-05", null, "2023-05-04"]);
  });
  it("knows one without a day by another with the same word", () => {
    expect(days("Thought 1\na\n\nThought 2\n4/13/2023\nb\n\nNote 1\nc")).toEqual([null, "2023-04-13"]);
  });
  it.each([
    ...["2023-04-05", "April 5, 2023", "Apr. 5th 2023", "5 April 2023", "the 5th of April 2023".slice(4)],
    ...["Wed 4/5/2023", "Wednesday, April 5, 2023", "4/5/2023, 9:30 PM", "4/5/2023 9pm", "**4/5/2023**"],
    ...["2023-04-05 (Wed)", "2023-04-05 Wed", "4/5/2023 (Wednesday)", "2023-04-05T09:30", "(4/5/2023)"],
    ...["9:30 PM, 4/5/2023", "4/5/2023 — 9:30 PM", "Wed 4/5/2023 at 9:30 pm"],
  ])("reads the day %s, below its number or beside it", (written) => {
    expect(days(`Thought 1\n${written}\na`)).toEqual(["2023-04-05"]);
    expect(days(`Thought 1: ${written}\na`)).toEqual(["2023-04-05"]);
  });
  it("leaves notes about the days of history alone", () => {
    expect(days("Note 1\nJune 6, 1944\na\n\nNote 2\n6/7/1944\nb")).toEqual([]);
    expect(days("Entry 1: 3 May 1865\na")).toEqual([]);
    // A day that is wrong is no reason to send the others anywhere.
    expect(days("Thought 1\n13/45/2023\na")).toEqual([null]);
  });
  it("takes no other words for a day", () => {
    for (const line of ["May the lamp burn 2023", "Mark 5 2023", "2023", "2023-13-45x", "Sunday morning"])
      expect(days(`Thought 1\n${line}\na`)).toEqual([]);
    expect(days("Thought 2023-04-05\na")).toEqual([]);
  });
  it("leaves numbered notes without a day to the book they are about", () => {
    expect(days("Note 1\n“A line.”\nNote 2\n“A line.”\nNote 3\n“A line.”")).toEqual([]);
  });
  it("reads a line of many spaces in a moment", () => {
    const began = performance.now();
    datedIn([`Note 1${" ".repeat(50_000)}x`, `Note 1 ${" ".repeat(250)}x`], "2026-01-01");
    expect(performance.now() - began).toBeLessThan(200);
  });
});

describe("NF-20 an author is no show", () => {
  const source = (title: string, person: string): PastedSource => ({
    ...{ id: title, title, person, show: "", medium: "book", kind: null, text: title, isOut: false },
  });
  it.each(["Plato", "bell hooks", "Ada Example"])("keeps two books by %s books", (person) => {
    const found = withShows([source("Republic", person), source("Symposium", person)]);
    expect(found.map(({ medium, show }) => [medium, show])).toEqual([
      ["book", ""],
      ["book", ""],
    ]);
    const read = withShows(
      [`Republic - ${person}`, `Symposium - ${person}`].map((text, index) => ({
        ...{ ...nameFrom(text), id: String(index), text, isOut: false },
      })),
    );
    expect(read.map(({ show }) => show)).toEqual(["", ""]);
  });
  it("asks when a name could be a show or an author, and goes back on No", () => {
    const found = withShows([source("Joy", "The Good Doctor"), source("Sorrow", "The Good Doctor")]);
    const asked = questionsAbout(found)!;
    expect(asked.questions).toMatchObject([{ type: "show", name: "The Good Doctor" }]);
    const no = { ...asked, questions: [{ ...asked.questions[0]!, answer: "no" }] };
    expect(settleSources(found, no)).toMatchObject([
      { person: "The Good Doctor", show: "", medium: "book" },
      { person: "The Good Doctor", show: "", medium: "book" },
    ]);
    expect(settleSources(found, asked)[0]).toMatchObject({ show: "The Good Doctor", medium: "talk" });
  });
  it("keeps the heading above a group, and what was said about its text", () => {
    const text = `# Evening Talks\n## Salt\n${long("It")}\n${long("We")}`;
    const group = [
      { ...source("Evening Talks", ""), text },
      { ...source("Oil", ""), text: `## Oil\n${long("It")}\n${long("We")}`, unmarked: "quote" as const },
    ];
    const asked = questionsAbout(group)!;
    const part = asked.questions.filter(({ type }) => type === "part");
    const each = settleSources(group, { at: 0, questions: part });
    expect(each.map(({ title, isOut }) => [title, isOut])).toEqual([
      ["Evening Talks", true],
      ["Salt", false],
      ["Oil", false],
    ]);
    expect(each[0]!.text).toBe("# Evening Talks");
    const one = settleSources(group, { at: 0, questions: [{ ...part[0]!, answer: "one" }] });
    expect(one).toMatchObject([{ title: "Evening Talks", unmarked: "quote" }]);
  });
  it("stays quick with hundreds of names that are nearly the same", () => {
    const many = Array.from({ length: 300 }, (_, index) =>
      source(
        `Tide ${index}`,
        `The Quiet Harbor beside the long road to the sea ${String(index).padStart(5, "ab")}`,
      ),
    );
    const from = performance.now();
    withShows(many);
    // About 0.2 s here. It was 30 s.
    expect(performance.now() - from).toBeLessThan(3000);
  });
});
