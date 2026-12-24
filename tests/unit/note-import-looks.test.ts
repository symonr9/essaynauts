import {
  DEFAULT_SETTINGS,
  paragraphsOf,
  PASSAGES,
  readFile,
  START_SETTINGS,
} from "@/features/note-import/shared/read";
import { personIn } from "@/features/note-import/shared/review";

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
    ["a list", "Groceries\nmilk\n\n- bread\n\n- salt"],
    ["a sentence on the second line", `Monday\nI went out.\n\n${long("A")}\n\n${long("B")}`],
  ])("reads %s the usual way", (_name, text) => {
    expect(readFile(text, START_SETTINGS)).toEqual(readFile(text, DEFAULT_SETTINGS));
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
