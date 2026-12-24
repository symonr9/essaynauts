import {
  DEFAULT_SETTINGS,
  FileProblem,
  decodeText,
  type ReadNote,
  readFile,
  splitBy,
} from "@/features/note-import/shared/read";

const EXAMPLE = `---
book: Dune
author: Frank Herbert
tags: [power, ecology]
---

## Chapter 3

> Fear is the mind-killer.
page: 12
note: Compare with the ending.

Paul is tested before he knows what the test is for.

## Book: Emma

She is wrong about everyone, and happily so.
`;
const HEADINGS = `---
book: Dune
---

## Fear as a test

Paul is tested before he knows what the test is for.

## Water

> A line copied from the book.

Every custom in the desert comes back to water.
`;
const texts = (source: string) => readFile(source).notes.map(({ kind, text }) => [kind, text]);
const only = (source: string): ReadNote => {
  const { notes } = readFile(source);
  expect(notes).toHaveLength(1);
  return notes[0]!;
};
const reasonOf = (work: () => unknown) => {
  try {
    work();
  } catch (error) {
    if (error instanceof FileProblem) return error.reason;
    throw error;
  }
  return null;
};

describe("NF-01 files without fields", () => {
  it.each([
    ["Unix line endings", "One thought.\n\nIts second paragraph.\n"],
    ["Windows line endings", "One thought.\r\n\r\nIts second paragraph.\r\n"],
    ["a byte order mark", "\uFEFFOne thought.\n\nIts second paragraph."],
  ])("keeps the words of a file with %s as one Thought", (_, source) => {
    const note = only(source);
    expect(note).toMatchObject({
      kind: "thought",
      text: "One thought.\n\nIts second paragraph.",
      work: null,
      tags: [],
      line: 1,
    });
  });

  it("names what it cannot read", () => {
    expect(reasonOf(() => decodeText(new Uint8Array([0xc3, 0x28])))).toBe("encoding");
    expect(reasonOf(() => decodeText(new Uint8Array([0x50, 0x4b, 0, 0])))).toBe("encoding");
    expect(reasonOf(() => readFile(" \n\n\t\n"))).toBe("empty");
    expect(reasonOf(() => readFile("---\ntype: Essay\n---\nLong."))).toBe("essay");
  });
});

describe("NF-02 fields", () => {
  it.each([
    ["between dashes", "---\nbook: Dune\npage: 012\n---\nText."],
    ["without dashes", "book: Dune\npage: 012\n\nText."],
    ["after one long dash", "—\nbook: Dune\npage: 012\n—\nText."],
    ["after mixed dashes", "—-\nBook : Dune\nPAGE: 012\n–––\n\nText."],
    ["with bold labels", "**Book:** Dune\n**Page**: 012\n\nText."],
    ["with quotation marks", "---\nbook: \"Dune\"\npage: '012'\n---\nText."],
    ["as a link to a page", "book: [[Books/Dune|the novel]]\npage: 012\n\nText."],
    ["without a space", "book:Dune\npage:012\n\nText."],
    ["right before the text", "book: Dune\npage: 012\nText."],
  ])("reads them %s", (_, source) => {
    expect(only(source)).toMatchObject({
      text: "Text.",
      page: "012",
      work: { medium: "book", name: "Dune" },
    });
  });

  it.each([
    ["directly after a title", "Sand\nbook: Dune\n\nText."],
    ["in dashes after a title", "Sand\n\n—\nbook: Dune\n—\n\nText."],
    ["after a title that is a heading", "# Sand\nbook: Dune\n\nText."],
  ])("reads them %s", (_, source) => {
    expect(only(source)).toMatchObject({ text: "Sand\n\nText.", work: { name: "Dune" } });
  });

  it("ignores case, spaces, hyphens and underscores in a name", () => {
    const { notes } = readFile("Director: Someone\nM-O_V I E: Stalker\nTV show: no\n\nText.");
    // The last work wins, and everything named stays.
    expect(notes[0]).toMatchObject({ work: { medium: "film", name: "Stalker", author: "Someone" } });
    expect(notes[0]!.also).toMatchObject([{ medium: "show", name: "no" }]);
  });

  it.each([
    ["[power, ecology]", ["power", "ecology"]],
    ["power, ecology, Power", ["power", "ecology"]],
    ["\n- power\n- ecology", ["power", "ecology"]],
    ["\n• #power\n• ecology", ["power", "ecology"]],
    ['["one, two", three]', ["one, two", "three"]],
  ])("reads the tags %j", (value, tags) => {
    expect(only(`book: Dune\ntags: ${value}\n\nText.`).tags).toEqual(tags);
  });

  it("does not split works at commas", () => {
    const note = only("also: Eat, Pray, Love\n\nText.");
    expect(note.also.map(({ name }) => name)).toEqual(["Eat, Pray, Love"]);
    expect(only("also: [[Dune]], [[Emma]]\n\nText.").also.map(({ name }) => name)).toEqual(["Dune", "Emma"]);
  });

  it.each([
    "Remember: milk\nbook club is on Friday",
    "https://example.com/story is worth it",
    "12:30 lunch\n\nThen a walk.",
    "She said: go",
    "---\nJust a line across the page\n---\nMore",
  ])("leaves ordinary text alone: %j", (source) => {
    const { notes, unknown } = readFile(source);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.text).toBe(source);
    expect(unknown).toEqual([]);
  });

  it("lists what it does not know and never fails", () => {
    const { notes, unknown } = readFile("---\nmood: calm\nowner: someone\nid: 1\nbook: Dune\n---\nText.");
    expect(unknown).toEqual([
      { name: "mood", value: "calm" },
      { name: "owner", value: "someone" },
      { name: "id", value: "1" },
    ]);
    expect(notes).toHaveLength(1);
    for (const name of ["owner", "id"]) expect(notes[0]).not.toHaveProperty(name);
  });

  it("refuses values that cannot be used, and says so", () => {
    const { notes, problems } = readFile(
      "---\nurl: javascript:alert(1)\ndate: 2026-02-31\nisbn: 12\nyear: soon\ntype: poem\n---\nText.",
    );
    expect(notes[0]).toMatchObject({ kind: "thought", url: null, date: null, work: null });
    expect(problems).toHaveLength(5);
  });

  it("makes a Link of an address with words or with a comment", () => {
    expect(only("url: https://example.com/a\n\nWorth keeping.")).toMatchObject({
      kind: "link",
      url: "https://example.com/a",
      text: "Worth keeping.",
    });
    expect(only("source: https://example.com/a\nnote: Read later")).toMatchObject({
      kind: "link",
      work: null,
      commentary: "Read later",
    });
    expect(texts("## First\nlink: https://example.com/1\n\n## Second\nlink: https://example.com/2")).toEqual([
      ["link", "First"],
      ["link", "Second"],
    ]);
  });

  it("uses the title as the first line, once", () => {
    expect(only("---\ntitle: Sand\n---\nText.").text).toBe("Sand\n\nText.");
    expect(only("---\ntitle: Sand\n---\n# Sand\n\nText.").text).toBe("Sand\n\nText.");
    expect(only("---\ntitle: Sand\n---\nSand\nText.").text).toBe("Sand\nText.");
    expect(readFile("---\ntitle: Sand\n---\n# Water\n\nText.").emptyHeadings).toEqual(["Sand"]);
  });

  it("reads a block of text in a field", () => {
    const note = only("---\nnote: |\n  First line\n  and more\nbook: Dune\n---\n> Words.");
    expect(note).toMatchObject({ commentary: "First line and more", work: { name: "Dune" } });
  });
});

describe("NF-07 headings and Quotes", () => {
  it("reads the first example in the plan", () => {
    const { notes, emptyHeadings } = readFile(EXAMPLE);
    expect(notes).toMatchObject([
      {
        kind: "quote",
        text: "Fear is the mind-killer.",
        commentary: "Compare with the ending.",
        work: { medium: "book", name: "Dune", author: "Frank Herbert" },
        chapter: "3",
        page: "12",
        tags: ["power", "ecology"],
        original: "> Fear is the mind-killer.\npage: 12\nnote: Compare with the ending.",
      },
      {
        kind: "thought",
        text: "Paul is tested before he knows what the test is for.",
        commentary: "",
        work: { name: "Dune" },
        chapter: "3",
        page: "",
      },
      {
        kind: "thought",
        text: "She is wrong about everyone, and happily so.",
        work: { name: "Emma", author: "" },
        chapter: "",
        tags: ["power", "ecology"],
      },
    ]);
    expect(emptyHeadings).toEqual([]);
  });

  it("reads the second example in the plan", () => {
    const { notes } = readFile(HEADINGS);
    expect(notes.map(({ kind, text, commentary }) => [kind, text, commentary])).toEqual([
      ["thought", "Fear as a test\n\nPaul is tested before he knows what the test is for.", ""],
      ["quote", "A line copied from the book.", ""],
      ["thought", "Water\n\nEvery custom in the desert comes back to water.", ""],
    ]);
    expect(notes.every(({ work }) => work?.name === "Dune")).toBe(true);
  });

  it("starts a Note at any level and keeps every heading", () => {
    const { notes, emptyHeadings } = readFile(
      "# One\n\nA\n\n### **Two** ###\n\nB\n\n###### Three\n\n## Four\n\n> Q\n\n## Five",
    );
    expect(notes.map(({ text, commentary }) => [text, commentary])).toEqual([
      ["One\n\nA", ""],
      ["Two\n\nB", ""],
      ["Q", "Four"],
    ]);
    expect(emptyHeadings).toEqual(["Three", "Five"]);
  });

  it("does not take a tag or code for a heading or a Quote", () => {
    const source = "#idea about code\n\n```sh\n# not a heading\n> not a quote\n~~~\n```\n\nDone.";
    expect(texts(source)).toEqual([["thought", source]]);
    expect(texts("~~~\n# open to the end\n> of the file")).toHaveLength(1);
  });

  it("keeps two paragraphs in one Quote, and ends it at an empty line", () => {
    expect(texts("> One.\n>\n> Two.\n\n>Three.\n> > Nested.\nMine.")).toEqual([
      ["quote", "One.\n\nTwo."],
      ["quote", "Three.\n> Nested."],
      ["thought", "Mine."],
    ]);
  });

  it("gives fields under a Quote to that Quote only", () => {
    const { notes } = readFile(
      "book: Dune\n\n> One.\nbook: Emma\nspeaker: Emma\ntags: wit\n\n> Two.\n\nMine.",
    );
    expect(notes.map(({ work, speaker, tags }) => [work?.name, speaker, tags])).toEqual([
      ["Emma", "Emma", ["wit"]],
      ["Dune", "", []],
      ["Dune", "", []],
    ]);
  });

  it("does not take text under a Quote for a field", () => {
    expect(texts("> One.\nRemember: this matters.")).toEqual([
      ["quote", "One."],
      ["thought", "Remember: this matters."],
    ]);
  });

  it.each([
    ["## Chapter IV", { chapter: "IV" }],
    ["## Chapter 3: The test", { chapter: "3: The test" }],
    ["### Page: 42", { page: "42" }],
    ["### Tags: power, sand", { tags: ["power", "sand"] }],
    ["# Movie: Stalker", { work: { medium: "film", name: "Stalker" } }],
  ])("sets a field with the heading %s", (heading, expected) => {
    const note = only(`${heading}\n\nText.`);
    expect(note).toMatchObject({ text: "Text.", ...expected });
  });

  it.each(["Chapter I loved most", "Page turners", "Note: buy milk", "Date: at the lake", "Book club"])(
    "keeps the heading “%s” as the start of a Note",
    (heading) => {
      expect(only(`## ${heading}\n\nText.`).text).toBe(`${heading}\n\nText.`);
    },
  );

  it("ends the page with its chapter and the place with its work", () => {
    const { notes } = readFile(
      "# Book: Dune by Frank Herbert\n## Chapter 3\n### Page: 42\nA\n## Chapter 4\nB\n# Book: Emma\nC",
    );
    expect(notes.map(({ work, chapter, page }) => [work?.name, chapter, page])).toEqual([
      ["Dune by Frank Herbert", "3", "42"],
      ["Dune by Frank Herbert", "4", ""],
      ["Emma", "", ""],
    ]);
  });

  it("keeps the fields of one pasted note away from the next", () => {
    const { notes } = readFile(
      "## First\nbook: Dune\ntags: sand\n\nA\n\n### Inside it\n\nB\n\n## Second\n\nC\n\n## Third\n—\nbook: Emma\n—\nD",
    );
    expect(notes.map(({ work, tags }) => [work?.name, tags])).toEqual([
      ["Dune", ["sand"]],
      ["Dune", ["sand"]],
      [undefined, []],
      ["Emma", []],
    ]);
  });

  it("gives a comment above everything to one Note", () => {
    const { notes } = readFile("---\nnote: From the train\n---\n## Chapter 1\n\n> One.\npage: 3\n\n> Two.");
    expect(notes.map(({ commentary }) => commentary)).toEqual(["From the train", ""]);
  });

  it("can leave headings or Quotes in the text", () => {
    const source = "# One\n\nA\n\n> Q\n\n# Two\n\nB";
    const kinds = (headings: boolean, quotes: boolean) =>
      readFile(source, { ...DEFAULT_SETTINGS, headings, quotes }).notes.map(({ kind, text }) => [kind, text]);
    expect(kinds(false, false)).toEqual([["thought", source]]);
    expect(kinds(true, false)).toEqual([
      ["thought", "One\n\nA\n\n> Q"],
      ["thought", "Two\n\nB"],
    ]);
    expect(kinds(false, true)).toEqual([
      ["thought", "# One\n\nA"],
      ["quote", "Q"],
      ["thought", "# Two\n\nB"],
    ]);
  });

  it.each([
    ["headings", (index: number) => `## Note ${index}\n\nWords ${index}.\n\n`],
    ["Quotes", (index: number) => `> Words ${index}.\npage: ${index}\n\n`],
  ])("reads a long file of %s in one pass", (_, part) => {
    const read = (length: number) => {
      const source = Array.from({ length }, (_, index) => part(index)).join("");
      const began = performance.now();
      expect(readFile(source).notes).toHaveLength(length);
      return performance.now() - began;
    };
    read(20_000);
    // Ten times the file takes about ten times as long. Work that grows with its square would take a hundred.
    expect(read(200_000)).toBeLessThan(40 * Math.max(read(20_000), 5));
  });
});

describe("words are never lost or given to the wrong work", () => {
  it("ends what is written under a field heading with that part", () => {
    const { notes } = readFile(
      "## Book: Dune\nauthor: Frank Herbert\ntags: desert\nspeaker: Paul\n\nA\n\n## Fear\n\nB\n\n## Book: Emma\n\nC",
    );
    expect(notes.map(({ work, tags, speaker }) => [work?.name, work?.author, tags, speaker])).toEqual([
      ["Dune", "Frank Herbert", ["desert"], "Paul"],
      ["Dune", "Frank Herbert", [], ""],
      ["Emma", "", [], ""],
    ]);
  });

  it.each([
    [
      "speech after a field",
      "## Scene\nspeaker: Paul\nJessica: You must go.",
      "Scene\n\nJessica: You must go.",
    ],
    ["a sentence that begins like a date", "Date: the evening we talked", "Date: the evening we talked"],
    [
      "a list after a list of tags",
      "tags: [sand, power]\n- Paul is tested\n- Water",
      "- Paul is tested\n- Water",
    ],
  ])("keeps %s in the Note", (_, source, text) => {
    expect(only(source).text).toBe(text);
  });

  it("keeps a sentence under a Quote that begins like a field", () => {
    const words = `Date: the evening ${"we talked ".repeat(30)}`.trim();
    expect(texts(`> Q\n${words}`)).toEqual([
      ["quote", "Q"],
      ["thought", words],
    ]);
  });

  it("still lists a field nobody knows between two known ones, in full", () => {
    const mood = "calm ".repeat(40).trim();
    const { notes, unknown } = readFile(`book: Dune\nmood: ${mood}\npage: 3\n\nText.`);
    expect(notes).toMatchObject([{ text: "Text.", page: "3" }]);
    expect(unknown).toEqual([{ name: "mood", value: mood }]);
  });

  it("uses an author without a work as the speaker of a Quote, and mentions it elsewhere", () => {
    expect(only("> Fear.\nby: Frank Herbert").speaker).toBe("Frank Herbert");
    expect(only("## By: the river\n\nText.").text).toBe("By: the river\n\nText.");
    const { problems } = readFile("author: Frank Herbert\n\nText.\n\nMore.");
    expect(problems).toEqual(["author: Frank Herbert is not used, because no work is named."]);
  });

  it("keeps every comment and related work", () => {
    expect(only("---\nnote: From the train\n---\n## Water\nnote: Compare\n\n> Q").commentary).toBe(
      "Water\n\nFrom the train\n\nCompare",
    );
    expect(only("> Q\nnote: one\nnote: two").commentary).toBe("one\ntwo");
    expect(only("also: Dune\nalso: Emma\n\nText.").also).toHaveLength(2);
    const { problems } = readFile("url: https://a.test\nurl: https://b.test\n\nText.");
    expect(problems).toEqual(["url: https://a.test is not used, because a Note has one address."]);
  });

  it.each([
    ["## Chapter 2 The Water", "2 The Water"],
    ["## Chapter Three", "Three"],
    ["## Chapter twenty-one: Sand", "twenty-one: Sand"],
  ])("does not leave the chapter before in place at %s", (heading, chapter) => {
    expect(readFile(`## Chapter 1\n\nA\n\n${heading}\n\nB`).notes[1]).toMatchObject({ chapter, text: "B" });
  });

  it("does not split an essay whose title is a heading", () => {
    expect(reasonOf(() => readFile("# My essay\ntype: essay\n\nIntro\n\n## Part\n\nMore"))).toBe("essay");
  });

  it("does not take inline code for the start of a block", () => {
    const { notes } = readFile("# Book: Dune\n\n```x = 1```\n\n# Book: Emma\n\nB");
    expect(notes.map(({ work }) => work?.name)).toEqual(["Dune", "Emma"]);
  });
});

it("splits a title from its author at the last “by”", () => {
  expect(splitBy("Stand by Me by Rob Reiner")).toEqual({ title: "Stand by Me", author: "Rob Reiner" });
  expect(splitBy("Dune")).toBeNull();
});

describe("NF-T13 files made to be slow", () => {
  const long = (part: string) => part.repeat(200_000);
  it.each([
    ["a line of backticks", `${long("`")}x\``],
    ["spaces before another kind of line break", `# ${long(" ")}\u2028x`],
    ["spaces after a field", `book: ${long(" ")}\u2028x`],
    ["spaces in a list item", `tags:\n- ${long(" ")}\u2028x`],
    ["stars", `${long("* ")}x`],
    ["number signs", `# a${long(" #")}x`],
    ["dashes", `${long("—-")}x`],
    ["quotation marks", `tags: ${long("' ")}x`],
    ["brackets", `tags: ${long("[[")}x`],
    ["a name with many words", `book: a${long(" by")} x`],
    ["a chapter", `# Chapter 3${long(" ")}x`],
    ["bold marks", `# ${long("**")}x`],
    [
      "tags on many lines",
      `---\ntags: ${Array.from({ length: 300_000 }, (_, index) => index).join()}\n${"tags: x\n".repeat(290)}---\nx`,
    ],
    ["long tags in a list", `tags:\n${`- ${"a,".repeat(40_000)}\n`.repeat(290)}`],
    ["quoted spaces", `>${long(" \n>")}`],
  ])("reads %s quickly", (_, source) => {
    const began = performance.now();
    try {
      readFile(source);
    } catch (error) {
      expect(error).toBeInstanceOf(FileProblem);
    }
    expect(performance.now() - began).toBeLessThan(2000);
  });

  it("stops at the most Notes and lines it may hold", () => {
    const refused = expect.objectContaining({ reason: "many" });
    expect(() => readFile("> a\n\n".repeat(11), undefined, 10)).toThrow(refused);
    expect(() => readFile("# a\nb\n".repeat(11), undefined, 10)).toThrow(refused);
    expect(readFile("> a\n\n".repeat(10), undefined, 10).notes).toHaveLength(10);
    expect(() => readFile("\n".repeat(1_000_001))).toThrow(refused);
  });
});

describe("NF-02 fields below a Quote", () => {
  it("reads them across one empty line when they can only be about the Quote", () => {
    const { notes } = readFile("> Q\n\npage: 12\nnote: Mine.\n\nMore.");
    expect(notes).toMatchObject([
      { kind: "quote", text: "Q", page: "12", commentary: "Mine." },
      { kind: "thought", text: "More.", page: "" },
    ]);
  });
  it("leaves a work or a second empty line alone", () => {
    expect(readFile("> Q\n\nbook: Emma\npage: 3").notes[0]).toMatchObject({ work: null, page: "" });
    expect(readFile("> Q\n\n\npage: 3").notes[0]).toMatchObject({ page: "" });
  });
});

describe("NF-07 what a heading sets", () => {
  it("lasts after the part of the file it stands in", () => {
    const { notes } = readFile("book: Dune\n\n# A\ntags: x\n\n## Book: Emma\nOne.\n\n# B\nTwo.");
    expect(notes).toMatchObject([
      { work: { name: "Emma" }, tags: ["x"] },
      { work: { name: "Emma" }, tags: [] },
    ]);
  });
  it("keeps a chapter or page when the lines below it name the work or the chapter", () => {
    expect(readFile("## Chapter 3\nbook: Dune\npage: 4\n\nOne.").notes).toMatchObject([
      { work: { name: "Dune" }, chapter: "3", page: "4" },
    ]);
    expect(readFile("## Page: 42\nchapter: 3\n\nOne.").notes).toMatchObject([{ chapter: "3", page: "42" }]);
  });
  it("says when a Quote without words had fields", () => {
    expect(readFile("One.\n\n>\nnote: Remember this").problems).toEqual([
      expect.stringContaining("line 3 has no words"),
    ]);
  });
});

describe("NF-07 a heading between two dash lines", () => {
  it("is not taken for a comment in a header", () => {
    expect(
      readFile("My reading notes\n---\n# Book: Dune\npage: 4\n---\nPaul is tested.").notes,
    ).toMatchObject([{ work: null }, { work: { name: "Dune" }, page: "4" }]);
  });
  it("leaves comments in a real header alone", () => {
    expect(readFile("---\n# mine\nbook: Dune\n---\nOne.").notes).toMatchObject([{ work: { name: "Dune" } }]);
  });
});

describe("NF-16 notes written as passages with blank lines between them", () => {
  const all = { ...DEFAULT_SETTINGS, blanks: true, copied: true, titled: true };
  const SCANNED = `The Quiet Harbor
ada example

"The tide keeps
no promises."
-Mother Example

"Salt is patient."
-"Small Songs" by Bo Sample
"So is the shore."
-Cy Tester

First passage.
Its second line.

# storms

A passage about storms.

## Boats
Right below the heading.

#1 Mend your nets
A numbered part.

____

__

The last one.
`;
  it("makes each passage a Quote with its work, place and speaker", () => {
    const { notes, emptyHeadings, problems } = readFile(SCANNED, all);
    expect(notes.map(({ text, chapter, speaker }) => [text, chapter, speaker])).toEqual([
      ['"The tide keeps\nno promises."', "", "Mother Example"],
      ['"Salt is patient."', "", '"Small Songs" by Bo Sample'],
      ['"So is the shore."', "", "Cy Tester"],
      ["First passage.\nIts second line.", "", ""],
      ["A passage about storms.", "storms", ""],
      ["Right below the heading.", "storms, Boats", ""],
      ["A numbered part.", "1 Mend your nets", ""],
      ["The last one.", "1 Mend your nets", ""],
    ]);
    expect(notes.every(({ kind }) => kind === "quote")).toBe(true);
    expect(
      notes.every(({ work }) => work?.name === "The Quiet Harbor" && work.author === "ada example"),
    ).toBe(true);
    expect({ emptyHeadings, problems }).toEqual({ emptyHeadings: [], problems: [] });
  });

  it("splits only when asked, and leaves everything else as it was", () => {
    expect(readFile("One.\n\nTwo.").notes).toHaveLength(1);
    const { notes } = readFile("One.\n\nTwo.\n\n```\na\n\nb\n```", { ...DEFAULT_SETTINGS, blanks: true });
    expect(notes.map(({ kind, text }) => [kind, text])).toEqual([
      ["thought", "One."],
      ["thought", "Two."],
      ["thought", "```\na\n\nb\n```"],
    ]);
  });

  it("keeps fields stronger than what the shape says", () => {
    const { notes } = readFile("book: Emma\ntype: thought\n\nOne.\n\nchapter: 3 is good.\n\n> Three.", all);
    expect(notes.map(({ kind, work }) => [kind, work?.name])).toEqual([
      ["thought", "Emma"],
      ["thought", "Emma"],
      ["quote", "Emma"],
    ]);
  });

  it("does not take a long line, a lone line or a list for a title or a speaker", () => {
    const long = "word ".repeat(60).trim();
    expect(readFile(`${long}\n\nTwo.`, all).notes).toMatchObject([
      { text: long, work: null },
      { work: null },
    ]);
    expect(readFile("Only words.", all).notes).toMatchObject([{ text: "Only words.", work: null }]);
    expect(readFile("Title\nWriter\n\nBuy:\n-Milk\n-Bread", all).notes).toMatchObject([
      { text: "Buy:\n-Milk\n-Bread", speaker: "" },
    ]);
  });

  it.each([
    ["# Chapter 12\nA.\n\n# Epilogue\nB.", ["12", "Epilogue"], []],
    ["## Chapter 3\n### Storms\n#### Boats\nText.", ["3, Storms, Boats"], []],
    ["# Part One\n## Chapter 3\n### Storms\nText.", ["Part One, 3, Storms"], []],
    ["# Chapter 3\nA.\n# Page 9\nB.", ["3", "3"], []],
    [
      `# ${"o".repeat(150)}\n## ${"i".repeat(60)}\nA.\n\nB.`,
      ["i".repeat(60), "i".repeat(60)],
      ["o".repeat(150)],
    ],
  ])("gives %j its place", (text, places, emptyHeadings) => {
    const reading = readFile(text, { ...DEFAULT_SETTINGS, blanks: true });
    expect(reading.notes.map(({ chapter }) => chapter)).toEqual(places);
    expect(reading.emptyHeadings).toEqual(emptyHeadings);
  });

  it("keeps a title from the fields, and a chapter field that says the same as an earlier heading", () => {
    const blanks = { ...DEFAULT_SETTINGS, blanks: true };
    for (const text of [
      "---\ntitle: The gale\nbook: Dune\n---\n# Chapter 3\n\nA passage.",
      "# Chapter 3\ntitle: The gale\n\nA passage.",
    ]) {
      expect(readFile(text, blanks).notes).toMatchObject([{ text: "The gale\n\nA passage.", chapter: "3" }]);
    }
    const { notes } = readFile("# Chapter 5\nA.\n\n# Storms\nchapter: 5\nB.", blanks);
    expect(notes.map(({ chapter }) => chapter)).toEqual(["5", "5, Storms"]);
  });

  it("says a repeated chapter once, and names one that does not fit", () => {
    const blanks = { ...DEFAULT_SETTINGS, blanks: true };
    expect(readFile("# Chapter 3\nchapter: 3\n\nA passage.", blanks).notes).toMatchObject([{ chapter: "3" }]);
    const [field, heading] = ["f".repeat(150), "h".repeat(60)];
    const { notes, problems } = readFile(`# ${heading}\nchapter: ${field}\n\nOne.\n\nTwo.`, blanks);
    expect(notes).toMatchObject([{ chapter: heading }, { chapter: heading }]);
    expect(problems).toEqual([
      `chapter: ${field} is not used, because it is too long together with the heading.`,
    ]);
  });

  it("starts a new place below a work", () => {
    const { notes } = readFile("# Storms\nA.\n## Book: Emma\nB.", { ...DEFAULT_SETTINGS, blanks: true });
    expect(notes).toMatchObject([{ chapter: "Storms" }, { chapter: "", work: { name: "Emma" } }]);
  });

  it("takes a title that is a heading, and no heading for an author", () => {
    expect(readFile("# The Quiet Harbor\nAda Example\n\nPassage.", all).notes).toMatchObject([
      { text: "Passage.", chapter: "", work: { name: "The Quiet Harbor", author: "Ada Example" } },
    ]);
    expect(readFile("Harbor\nAda\n#1 Rest\nPassage", all).notes).toMatchObject([
      { text: "Passage", chapter: "1 Rest", work: { name: "Harbor", author: "Ada" } },
    ]);
    expect(readFile("Harbor\n#1 Rest\n\nText", all).notes).toMatchObject([
      { text: "Text", chapter: "1 Rest", work: { name: "Harbor", author: "" } },
    ]);
    expect(readFile("# Chapter 1\nText\n\nMore", all).notes[0]).toMatchObject({ chapter: "1", work: null });
  });

  it("credits only the quoted paragraph above, and only to a name", () => {
    const copied = { ...DEFAULT_SETTINGS, copied: true };
    expect(
      readFile('"One." she said.\n\nMy own.\n\n"Two."\n-Bob', copied).notes.map((one) => [
        one.text,
        one.speaker,
      ]),
    ).toEqual([
      ['"One." she said.\n\nMy own.', ""],
      ['"Two."', "Bob"],
    ]);
    const talk = '"I will not go."\n—Then stay, he said.';
    expect(readFile(talk, copied).notes).toMatchObject([{ text: talk, speaker: "" }]);
  });

  it("keeps only its own lines as the source of a part without words", () => {
    const { notes } = readFile("#1 a\nurl: https://a.example\n#2 b\nurl: https://b.example", {
      ...DEFAULT_SETTINGS,
      blanks: true,
    });
    expect(notes[0]!.original).toBe("#1 a\nurl: https://a.example");
  });

  it.each([
    ["dashes far below", `# h\n${"\n".repeat(490_000)}${"-A\n".repeat(490_000)}`, false],
    ["dashes below a line of spaces", `${" ".repeat(1_000_000)}a\n${"-A\n".repeat(300_000)}`, true],
  ])("stays fast with %s", (_name, text, blanks) => {
    const start = performance.now();
    readFile(text, { ...all, blanks });
    expect(performance.now() - start).toBeLessThan(2_000);
  });

  it("keeps a heading that is too long for a place", () => {
    const heading = "long ".repeat(50).trim();
    const { notes } = readFile(`# ${heading}\nOne.\n\nTwo.`, { ...DEFAULT_SETTINGS, blanks: true });
    expect(notes).toMatchObject([{ text: `${heading}\n\nOne.`, chapter: "" }, { text: "Two." }]);
  });
});
