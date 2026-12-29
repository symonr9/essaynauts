import {
  checkCitations,
  type Citation,
  citationBlocks,
  findLooseReferences,
  freeLabel,
} from "@/features/essays/shared/citations";
import {
  countWords,
  type DocNode,
  imageNames,
  isEssayDocument,
  plainText,
} from "@/features/essays/shared/document";
import {
  exportMarkdown,
  fromSource,
  sameContent,
  switchMode,
  toMarkdown,
  quotationPoint,
} from "@/features/essays/shared/markdown";

const text = (value: string, ...marks: string[]): DocNode => ({
  type: "text",
  text: value,
  ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
});
const paragraph = (...content: DocNode[]): DocNode => ({ type: "paragraph", content });
const doc = (...content: DocNode[]): DocNode => ({ type: "doc", content });

const SUPPORTED = `# Trust

The **gate** stays *open* and ~~shut~~ \`latched\`. See [the note](https://example.test/a "Title").

1. One
   - Nested
     - Deeper
2. Two

- [x] Asked
- [ ] Answered

| Action | Question |
| --- | :-: |
| Waiting | For **whom**? |
| A \\| B | |

> I left the gate open.[^gate]

\`\`\`js title
const a = "**not bold**";
\`\`\`

![A gate](images/gate-1a2b.png)

---

<aside onclick="x()">kept</aside>

Text with <b>inline</b> tags.

[^gate]: A. Vale, *The Orchard Gate*, p. 17.

    A second paragraph.
`;

describe("ED-03 and ED-08 conversion", () => {
  it("keeps every supported construct through both directions", () => {
    const first = fromSource(SUPPORTED);
    expect(first.issues).toEqual([]);
    const markdown = toMarkdown(first.doc);
    const again = fromSource(markdown);
    expect(sameContent(first.doc, again.doc)).toBe(true);
    expect(toMarkdown(again.doc)).toBe(markdown);
    for (const part of [
      "**gate**",
      "*open*",
      "~~shut~~",
      "`latched`",
      '[the note](https://example.test/a "Title")',
      "   - Nested",
      "- [x] Asked",
      "| Action | Question |",
      "A \\| B",
      "> I left the gate open.[^gate]",
      "```js title",
      "![A gate](images/gate-1a2b.png)",
      '<aside onclick="x()">kept</aside>',
      "<b>inline</b>",
      "[^gate]: A. Vale, *The Orchard Gate*, p. 17.",
      "    A second paragraph.",
    ]) {
      expect(markdown).toContain(part);
    }
  });

  it("notices when a conversion would lose something", () => {
    const merged = doc({
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [{ type: "tableHeader", attrs: { colspan: 2 }, content: [paragraph(text("wide"))] }],
        },
        {
          type: "tableRow",
          content: [1, 2].map((n) => ({ type: "tableCell", content: [paragraph(text(`${n}`))] })),
        },
      ],
    });
    const result = switchMode({ v: 1, mode: "visual", content: merged });
    expect(result.issues.map(({ kind }) => kind)).toEqual(["removed"]);
    expect(result.document.content).toContain("wide");
    const mixed = switchMode({ v: 1, mode: "source", content: "- [ ] a\n- b" });
    expect(mixed.issues[0]!.message).toContain("task");
  });

  it.each([
    ["an undefined footnote", "Waiting.[^gate]", "gate"],
    ["an open fence", "```\ncode", "fence"],
    ["a footnote defined twice", "x[^a]\n\n[^a]: one\n\n[^a]: two", "twice"],
  ])("reports %s as unfinished", (_, source, message) => {
    const { issues } = switchMode({ v: 1, mode: "source", content: source });
    expect(issues[0]).toMatchObject({ kind: "unfinished" });
    expect(issues[0]!.message).toContain(message);
  });

  it.each([
    "* not a list",
    "1. not ordered",
    "# not a heading",
    "a_b_c and *stars*",
    "[^x] typed",
    "<b>typed</b>",
    "trailing space ",
    " leading",
    "a | b",
    "&amp; and &",
    "שלום world",
    "é café",
    "漢字 と かな",
    "a\\b",
    "> not a quote",
    "https://example.test/x_y_z",
    "+ plus",
    "![x](y)",
    "~~no~~",
    "```",
    "---",
    "=== ",
    "👩‍🚀 ok",
  ])("keeps the typed text %p", (value) => {
    const original = doc(
      paragraph(text(value)),
      paragraph(text("x "), text(value, "bold"), text("y", "italic", "bold")),
    );
    expect(plainText(fromSource(toMarkdown(original)).doc)).toBe(plainText(original));
  });

  it("exports unfinished source exactly as typed", () => {
    const content = "Unfinished **bold\n\n[^x";
    expect(exportMarkdown("A * title", { v: 1, mode: "source", content })).toBe(
      `# A \\* title\n\n${content}\n`,
    );
  });
});

describe("W-07 stored format", () => {
  it("accepts only content this version understands", () => {
    expect(isEssayDocument({ v: 1, mode: "visual", content: doc(paragraph()) })).toBe(true);
    expect(isEssayDocument({ v: 1, mode: "source", content: "" })).toBe(true);
    expect(isEssayDocument({ v: 2, mode: "visual", content: doc() })).toBe(false);
    expect(isEssayDocument({ v: 1, mode: "visual", content: doc({ type: "timeline" }) })).toBe(false);
    expect(isEssayDocument({ v: 1, mode: "visual", content: doc(paragraph(text("a", "glow"))) })).toBe(false);
    expect(isEssayDocument({ v: 1, mode: "source", content: 3 })).toBe(false);
  });
});

describe("ED-07 word count", () => {
  const count = (source: string) => countWords(fromSource(source).doc);
  it("counts visible text once and ignores syntax", () => {
    expect(count(Array(499).fill("gate").join(" "))).toBe(499);
    expect(count("# One two\n\n> three\n\n```\nfour\n```\n\n| five |\n| --- |\n| six |\n\n- seven")).toBe(7);
    expect(count("**un**finished [link text](https://example.test/a-b-c)")).toBe(3);
    expect(count("![five words of alternative text](images/a.png)\n\n<div>markup</div>")).toBe(0);
    expect(count("A note.[^a]\n\n[^a]: Two words")).toBe(4);
    expect(count("don't stop — now…")).toBe(3);
    expect(count("漢字を書く")).toBeGreaterThan(1);
  });
  it("leaves out reference entries that Essaynauts generated", () => {
    const { doc: parsed } = fromSource("Kept.[^gate]\n\n[^gate]: A. Vale, The Orchard Gate, p. 17.");
    expect(countWords(parsed, new Set(["gate"]))).toBe(1);
  });
});

describe("ED-08 citations", () => {
  const citation: Citation = {
    id: "c1",
    label: "orchard",
    noteId: "n1",
    bookId: "b1",
    text: "I left the gate open.",
    source: "A. Vale, The Orchard Gate, p. 17.",
    saved: "same",
    book: null,
  };
  const states = (source: string) =>
    checkCitations(fromSource(source).doc, [citation]).map((item) => item.state);

  it("verifies exact words and flags edits, copies and foreign labels", () => {
    const { quote, entry } = citationBlocks(citation.text, "orchard", citation.source);
    const markdown = toMarkdown(doc(quote, entry));
    expect(markdown).toBe(
      "> I left the gate open.[^orchard]\n\n[^orchard]: A. Vale, The Orchard Gate, p. 17.\n",
    );
    expect(states(markdown)).toEqual(["verified"]);
    const end = "\n\n[^orchard]: x";
    expect(states(`> I left the gate shut.[^orchard]${end}`)).toEqual(["changed"]);
    expect(states(`As “I left the gate open.”[^orchard] shows${end}`)).toEqual(["verified"]);
    expect(states(`My own words.[^orchard]${end}`)).toEqual(["changed"]);
    expect(states(`> I left the gate open.[^orchard]\n\nCopied.[^orchard]${end}`)).toEqual([
      "verified",
      "changed",
    ]);
    expect(states("> I left the gate open.[^renamed]\n\n[^renamed]: x")).toEqual([]);
  });

  it("keeps line breaks inside a quotation verified", () => {
    const poem = { ...citation, text: "One line\nanother line\n\na third" };
    const { quote, entry } = citationBlocks(poem.text, "orchard", poem.source);
    const parsed = fromSource(toMarkdown(doc(quote, entry))).doc;
    expect(checkCitations(parsed, [poem])[0]!.state).toBe("verified");
  });

  it("chooses a label that is free", () => {
    expect(freeLabel("The Orchard Gate", [])).toBe("orchard");
    expect(freeLabel("The Orchard Gate", ["Orchard", "orchard-2"])).toBe("orchard-3");
    expect(freeLabel("百年の孤独", [])).toBe("source");
  });

  it("finds attachments in unfinished source", () => {
    expect(imageNames({ v: 1, mode: "source", content: "![a](images/gate-1.png" })).toEqual(["gate-1.png"]);
  });
});

describe("ED-08 finding the source of a renamed reference", () => {
  const quotes = [{ id: "quote", text: "I left the gate open." }];
  const loose = (source: string) => findLooseReferences(fromSource(source).doc, [], quotes);

  it("offers a source only when the words match exactly", () => {
    expect(loose("> I left the gate open.[^renamed]\n\n[^renamed]: Vale.")).toEqual([
      { label: "renamed", noteId: "quote", start: 0, end: 21, text: "I left the gate open." },
    ]);
    expect(loose("She wrote “the gate”.[^part]\n\n[^part]: Vale.")).toEqual([]);
    expect(loose("She wrote “the gate”[^part].\n\n[^part]: Vale.")).toEqual([
      { label: "part", noteId: "quote", start: 7, end: 15, text: "the gate" },
    ]);
    expect(loose("> I shut the gate.[^renamed]\n\n[^renamed]: Vale.")).toEqual([]);
    expect(loose("My own thought.[^1]\n\n[^1]: Mine.")).toEqual([]);
  });
});

describe("SIDE-01 where a quotation goes in Markdown", () => {
  const at = (marked: string) => {
    const cursor = marked.indexOf("|");
    const source = marked.replace("|", "");
    const point = quotationPoint(source, cursor);
    return `${source.slice(0, point)}|${source.slice(point)}`;
  };
  it.each([
    ["a paragraph it may split", "one |two", "one |two"],
    ["a code block", "```\nco|de\n```\n\nend", "```\ncode\n```|\n\nend"],
    ["a list", "- a\n- |b\n\nend", "- a\n- b|\n\nend"],
    ["the references", "a[^1]\n\n[^1]: No|te.", "a[^1]\n\n|[^1]: Note."],
    ["an empty essay", "|", "|"],
  ])("keeps %s whole", (_, marked, expected) => {
    expect(at(marked)).toBe(expected);
  });
  it("goes after a table", () => {
    const table = "| a | b |\n| - | - |\n| 1 | 2 |";
    expect(quotationPoint(`${table}\n\nend`, table.length - 4)).toBe(table.length);
  });
});
