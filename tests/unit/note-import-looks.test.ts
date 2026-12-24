import {
  DEFAULT_SETTINGS,
  paragraphsOf,
  PASSAGES,
  readFile,
  START_SETTINGS,
} from "@/features/note-import/shared/read";
import { personIn } from "@/features/note-import/shared/people";

const long = (word: string) =>
  `${word} keeps the harbor quiet while the boats come home, and nobody asks them why they were late.`;
const BOOK = `Letters from the Harbor
Ada Example

# After ten winters

${long("Patience")}

${long("Work")}

## regret

${long("Regret")}

# from Mara von Example

To her

${long("Hope")}

Tom 12 lunch
`;

describe("NF-18 deciding how to read a file from what it looks like", () => {
  it("reads a title, a writer and passages as Quotes", () => {
    const { settings, notes } = readFile(BOOK, START_SETTINGS);
    expect(settings).toEqual(PASSAGES);
    expect(
      notes.map(({ kind, text, commentary, chapter, tags }) => [kind, text, commentary, chapter, tags]),
    ).toEqual([
      ["quote", long("Patience"), "", "After ten winters", []],
      ["quote", long("Work"), "", "After ten winters", []],
      ["quote", long("Regret"), "", "After ten winters", ["regret"]],
      ["quote", long("Hope"), "To her", "from Mara von Example", []],
      ["quote", "Tom 12 lunch", "", "from Mara von Example", []],
    ]);
    expect(notes[3]!.original).toBe(`To her\n\n${long("Hope")}`);
  });

  it("reads quoted words with names below them as Quotes, without a title", () => {
    const text = `"${long("Salt")}"\n-Cy Tester\n\n"${long("Rope")}"\n-Bo Sample`;
    expect(readFile(text, START_SETTINGS)).toMatchObject({
      settings: { ...PASSAGES, titled: false },
      notes: [{ speaker: "Cy Tester" }, { speaker: "Bo Sample" }],
    });
  });

  it.each([
    ["fields", `---\nbook: Dune\n---\n${long("A")}\n\n${long("B")}\n\n${long("C")}`],
    ["fields without dashes", `book: Dune\n\n${long("A")}\n\n${long("B")}`],
    ["marked Quotes", `Dune\nFrank Herbert\n\n> ${long("A")}\n\n${long("B")}\n\n${long("C")}`],
    ["the reader's own paragraphs", `${long("A")}\n\n${long("B")}\n\n${long("C")}`],
    ["a title alone", `Thoughts\n\n${long("A")}\n\n${long("B")}`],
    ["fields below a title", `My notes\nbook: Dune\n\n"One."\n-Al Tester\n\nMine.\n\n"Two."\n-Bo Sample`],
    ["fields below a heading", `T\nAda Example\n\n# One\npage: 3\n\n${long("A")}\n\n${long("B")}`],
    ["a topic on the second line", `Team meeting\nProject planning\n\n${long("A")}\n\n${long("B")}`],
    ["a month on the second line", `Dream journal\nLast March\n\n${long("A")}\n\n${long("B")}`],
    ["a date on the second line", `Dream journal\nMarch 2024\n\n${long("A")}\n\n${long("B")}`],
    ["a sentence without a period", `# Trip to Rome\nWe arrived late\n\n${long("A")}\n\n${long("B")}`],
    ["a list", "Groceries\nmilk\n\n- bread\n\n- salt"],
    ["a sentence on the second line", `Monday\nI went out.\n\n${long("A")}\n\n${long("B")}`],
  ])("reads %s the usual way", (_name, text) => {
    expect(readFile(text, START_SETTINGS)).toEqual(readFile(text, DEFAULT_SETTINGS));
  });

  it.each(["Ada Example", "Mara von der Example", "C. S. Sample", "by Ada Example"])(
    "takes %j for a name",
    (name) => {
      const text = `Harbor\n${name}\n\n${long("A")}\n\n${long("B")}`;
      expect(readFile(text, START_SETTINGS).settings).toEqual(PASSAGES);
    },
  );

  it("takes a name without capitals when the file has headings or credits too", () => {
    const text = `Harbor\nada mark example\n\n# One\n\n${long("A")}\n\n${long("B")}`;
    expect(readFile(text, START_SETTINGS).settings).toEqual(PASSAGES);
  });

  it("reads a huge heading once and not for each Note", () => {
    const text = `T\nAda Example\n\n# A\n\n## ${"wide word ".repeat(300_000)}\n\n### t\n\n${long("A")}\n\n${long("B")}\n\n${"Short one.\n\n".repeat(9_000)}`;
    const start = performance.now();
    expect(readFile(text, START_SETTINGS).notes[0]).toMatchObject({ tags: ["t"] });
    expect(performance.now() - start).toBeLessThan(4_000);
  }, 20_000);

  it("keeps a heading that names a person in the place, also below another one", () => {
    const { notes } = readFile(`T\nA B\n\n# Letters\n\n## From Mara Example\n\n${long("X")}`, PASSAGES);
    expect(notes[0]).toMatchObject({ chapter: "Letters, From Mara Example", tags: [] });
  });

  it("keeps the tag when the chapter above it is too long, and names the chapter", () => {
    const part = "part ".repeat(50).trim();
    const { notes, emptyHeadings } = readFile(
      `T\nA B\n\n# ${part}\n\n## regret\n\n${long("X")}\n\n${long("Y")}`,
      PASSAGES,
    );
    expect(notes).toMatchObject([
      { chapter: "", tags: ["regret"], commentary: "" },
      { chapter: "", tags: ["regret"] },
    ]);
    expect(emptyHeadings).toEqual([part]);
  });

  it("leaves marked Quotes alone, and names a topic that no longer fits", () => {
    const { notes } = readFile(`> Fear kills the mind\npage: 12\n\n${long("X")}`, {
      ...PASSAGES,
      titled: false,
    });
    expect(notes).toMatchObject([{ text: "Fear kills the mind", page: "12" }, { commentary: "" }]);
    const tags = Array.from({ length: 50 }, (_, index) => `t${index}`).join(", ");
    const { problems } = readFile(`tags: ${tags}\n\n# A\n\n## regret\n\n${long("X")}`, PASSAGES);
    expect(problems).toEqual(["Only the first 50 tags are used, so regret is not one."]);
  });

  it("keeps lists of short lines, last lines and verse apart from labels", () => {
    const texts = (text: string) =>
      readFile(text, PASSAGES).notes.map((note) => [note.commentary, note.text]);
    expect(texts(`T\nA B\n\nOne\n\nTwo\n\nThree\n\n${long("X")}`)).toHaveLength(4);
    expect(texts(`T\nA B\n\nIs it?\n\n${long("X")}`)).toEqual([
      ["", "Is it?"],
      ["", long("X")],
    ]);
    expect(texts(`T\nA B\n\nTo her\n\n# Next\n\n${long("X")}`)).toEqual([
      ["", "To her"],
      ["", long("X")],
    ]);
  });

  it("keeps a chapter below a part, and a topic that is too long for a tag", () => {
    const { notes } = readFile(
      `T\nA B\n\n# Part One\n\n## Chapter 3\n\n### ${"long ".repeat(15)}\n\n${long("X")}`,
      PASSAGES,
    );
    expect(notes[0]).toMatchObject({ chapter: `Part One, 3, ${"long ".repeat(15).trim()}`, tags: [] });
  });
});

describe("NF-19 what the reader may want to look at", () => {
  it("finds paragraphs and not the lines of a scan", () => {
    expect(paragraphsOf("One went on\nand on.\nTwo is here.\n“Three” too.")).toEqual([
      "One went on\nand on.",
      "Two is here.",
      "“Three” too.",
    ]);
    expect(paragraphsOf("He said it.”\n\nthen left")).toEqual(["He said it.”", "then left"]);
    expect(paragraphsOf("the\n“outcasts”,\nI noticed")).toHaveLength(1);
  });

  it.each([
    ["from Mara von Example", "Mara von Example"],
    ["From Mara Example", "Mara Example"],
    ["Letters by Cy Tester", "Cy Tester"],
    ["12, from Mara Example", "Mara Example"],
    ["to Bo Sample", null],
    ["from Egypt", null],
    ["from the Old Testament", null],
    ["Mara Example", null],
  ])("sees who %j names", (chapter, name) => {
    expect(personIn(chapter)).toBe(name);
  });
});
