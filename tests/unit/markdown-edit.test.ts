import { fromSource } from "@/features/essays/shared/markdown";
import {
  changeTable,
  continueLine,
  formatAt,
  insertFootnote,
  imageAt,
  insertImage,
  insertTable,
  setBlock,
  setLink,
  type TableStep,
  type TextEdit,
  toggleLines,
  toggleMark,
} from "@/features/essays/shared/markdown-edit";

/** Text with its selection between two bars, or a caret as one bar. */
function read(marked: string): [string, number, number] {
  const start = marked.indexOf("|");
  const end = marked.lastIndexOf("|");
  return [marked.replaceAll("|", ""), start, end === start ? start : end - 1];
}
const show = (text: string, edit: TextEdit | null): string => {
  if (!edit) return "unchanged";
  const next = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
  const [start, end] = edit.select;
  return start === end
    ? `${next.slice(0, start)}|${next.slice(start)}`
    : `${next.slice(0, start)}|${next.slice(start, end)}|${next.slice(end)}`;
};
type Tool = (text: string, start: number, end: number) => TextEdit | null;
const use = (marked: string, tool: Tool) => {
  const [text, start, end] = read(marked);
  return show(text, tool(text, start, end));
};

describe("ED-08 the toolbar in Markdown", () => {
  it.each([
    ["a |calm| sea", "bold", "a **|calm|** sea"],
    ["a **|calm|** sea", "bold", "a |calm| sea"],
    ["a |**calm**| sea", "bold", "a |calm| sea"],
    ["a ca|lm sea", "italic", "a *ca|lm* sea"],
    ["a *ca|lm* sea", "italic", "a ca|lm sea"],
    ["a | sea", "bold", "a **|** sea"],
    ["a **|** sea", "bold", "a | sea"],
    ["***|both|***", "italic", "**|both|**"],
    ["***|both|***", "bold", "*|both|*"],
    ["a | calm | sea", "strike", "a  ~~|calm|~~  sea"],
    ["a |word| here", "code", "a `|word|` here"],
    ["|- one\n- two|", "bold", "|- **one**\n- **two**|"],
    ["|one\n\ntwo|", "italic", "|*one*\n\n*two*|"],
    ["```\nco|de\n```", "bold", "unchanged"],
  ] as const)("marks %j as %s", (before, mark, after) => {
    expect(use(before, (text, start, end) => toggleMark(text, start, end, mark))).toBe(after);
  });

  it.each([
    ["on|e", "bulletList", "- on|e"],
    ["- on|e", "bulletList", "on|e"],
    ["- on|e", "orderedList", "1. on|e"],
    ["|one\ntwo|", "orderedList", "|1. one\n2. two|"],
    ["|- one\n- two|", "taskList", "|- [ ] one\n- [ ] two|"],
    ["- [x] on|e", "taskList", "on|e"],
    ["on|e", "blockquote", "> on|e"],
    ["> on|e", "blockquote", "on|e"],
    ["|", "bulletList", "- |"],
  ] as const)("makes the lines of %j a %s", (before, kind, after) => {
    expect(use(before, (text, start, end) => toggleLines(text, start, end, kind))).toBe(after);
  });

  it.each([
    ["Tit|le", "h2", "## Tit|le"],
    ["## Tit|le", "h3", "### Tit|le"],
    ["## Tit|le", "paragraph", "Tit|le"],
    ["on|e", "codeBlock", "```\non|e\n```"],
    ["```js\non|e\n```", "paragraph", "|one|"],
  ])("sets the style of %j to %s", (before, block, after) => {
    expect(use(before, (text, start, end) => setBlock(text, start, end, block))).toBe(after);
  });

  it("adds, changes and removes a link", () => {
    const link =
      (href: string): Tool =>
      (text, start, end) =>
        setLink(text, start, end, href);
    expect(use("a |calm| sea", link("https://a.test"))).toBe("a [calm](https://a.test)| sea");
    expect(use("a [ca|lm](https://a.test) sea", link("https://b.test"))).toBe(
      "a [calm](https://b.test)| sea",
    );
    expect(use("a [**ca|lm**](https://a.test) sea", link(""))).toBe("a **calm**| sea");
    expect(use("|", link("https://a.test/x(y)"))).toBe("[https://a.test/x(y)](<https://a.test/x(y)>)|");
  });

  it("finds the image the caret is in, and none beside it or in code", () => {
    const at = (marked: string) => {
      const text = marked.replaceAll("|", "");
      const start = marked.indexOf("|");
      const end = marked.lastIndexOf("|");
      return imageAt(text, start, end > start ? end - 1 : end);
    };
    expect(at("a ![a \\[ga|te\\]](images/a.png)")).toMatchObject({
      src: "images/a.png",
      alt: "a [gate]",
      start: 2,
    });
    expect(at("a |![gate](images/a.png)| b")).toMatchObject({
      src: "images/a.png",
      alt: "gate",
      start: 2,
      end: 23,
    });
    expect(at("a ![gate](images/a.png)|")).toBeNull();
    const titled = at('a ![ga|te](images/a.png "Harbor \\"1920\\"")')!;
    expect(titled.title).toBe('Harbor "1920"');
    const again = insertImage(0, 0, titled.src, "door", titled.title);
    expect(again.text).toBe('![door](images/a.png "Harbor \\"1920\\"")');
    expect(at("a |![gate](images/a.png)")).toBeNull();
    expect(at("`![ga|te](images/a.png)`")).toBeNull();
  });

  it("adds an image, a table and a footnote that read back as themselves", () => {
    const image = insertImage(0, 0, "/api/images/a.png", "a [lamp]");
    const types = (text: string) => fromSource(text).doc.content!.map((node) => node.type);
    expect(fromSource(image.text).doc.content![0]!.content![0]).toMatchObject({
      type: "image",
      attrs: { alt: "a [lamp]" },
    });
    for (const before of ["one|", "one\n|", "one\n\n|", "on|e\ntwo", "|"]) {
      const [text, at] = read(before);
      const edit = insertTable(text, at);
      const next = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
      expect(types(next)).toContain("table");
      expect(next.slice(...edit.select)).toBe("Heading");
    }
    const noted = use("one| two\n", (text, at) => insertFootnote(text, at, "1"));
    expect(noted).toBe("one[^1] two\n\n[^1]: |");
    expect(types(noted.replace("|", "note"))).toEqual(["paragraph", "footnoteDefinition"]);
  });

  it("changes the table around the caret and keeps its cells as written", () => {
    const table = "> | a | b |\n> | :-- | --: |\n> | **c** | d \\| e |";
    const step = (name: TableStep) => {
      const edit = changeTable(table, table.indexOf("c"), name)!;
      return table.slice(0, edit.start) + edit.text + table.slice(edit.end);
    };
    expect(step("addRow")).toBe("> | a | b |\n> | :-- | --: |\n> | **c** | d \\| e |\n> |  |  |");
    expect(step("addColumn")).toBe("> | a |  | b |\n> | :-- | --- | --: |\n> | **c** |  | d \\| e |");
    expect(step("deleteRow")).toBe("> | a | b |\n> | :-- | --: |");
    expect(step("deleteColumn")).toBe("> | b |\n> | --: |\n> | d \\| e |");
    expect(step("deleteTable")).toBe("> ");
    expect(changeTable("no table", 2, "addRow")).toBeNull();
  });

  it.each([
    ["- one|", "- one\n- |"],
    ["9. one|", "9. one\n10. |"],
    ["- [x] one|", "- [x] one\n- [ ] |"],
    ["> one|", "> one\n> |"],
    ["- one\n- |", "- one\n|"],
    ["one|", "unchanged"],
    ["|- one", "unchanged"],
  ])("continues %j after Return", (before, after) => {
    expect(use(before, (text, at) => continueLine(text, at))).toBe(after);
  });

  it("says what the text at the caret is", () => {
    const at = (marked: string) => formatAt(...read(marked));
    expect(at("## A **bo|ld** title")).toMatchObject({ block: "h2", marks: { bold: true, italic: false } });
    expect(at("- [ ] do| it").lines).toMatchObject({ taskList: true, bulletList: false });
    expect(at("> [a](https://a.test)|").lines.blockquote).toBe(true);
    expect(at("[a|b](https://a.test)").link).toBe("https://a.test");
    expect(at("```\n\n**no|**\n```")).toMatchObject({ block: "codeBlock", marks: { bold: false } });
    expect(at("```\na\n```\n\n**yes|**")).toMatchObject({ block: "paragraph", marks: { bold: true } });
    const table = "| a | b |\n| - | - |\n| c | d |";
    expect(formatAt(table, table.indexOf("d"), table.indexOf("d")).table).toBe(true);
  });

  it("takes a mark or list off several lines on a second press", () => {
    const twice = (text: string, tool: Tool) => {
      const once = tool(text, 0, text.length)!;
      return [once.text, tool(once.text, 0, once.text.length)!.text];
    };
    const two = "- one\n- two";
    expect(twice(two, (...at) => toggleMark(...at, "bold"))).toEqual(["- **one**\n- **two**", two]);
    expect(twice(two, (...at) => toggleMark(...at, "italic"))).toEqual(["- *one*\n- *two*", two]);
    const bold = "**one**\n**two**";
    expect(twice(bold, (...at) => toggleMark(...at, "italic"))).toEqual(["***one***\n***two***", bold]);
    // Only the lines without the mark get it, and two bold words with others between them are not one.
    expect(toggleMark("**one**\ntwo", 0, 11, "bold")!.text).toBe("**one**\n**two**");
    expect(toggleMark("**a** and **b**\ntwo", 0, 19, "bold")!.text).not.toContain("a** and **b\n");
    const tasks = "- [ ] a\n- [ ] b";
    expect(toggleLines(tasks, 0, tasks.length, "taskList")!.text).toBe("a\nb");
    expect(toggleLines(tasks, 0, tasks.length, "bulletList")!.text).toBe("- a\n- b");
  });

  it("joins bold and italic where nothing is written yet", () => {
    expect(use("a **|**", (...at) => toggleMark(...at, "italic"))).toBe("a ***|***");
    expect(use("a ***|***", (...at) => toggleMark(...at, "bold"))).toBe("a *|*");
  });

  it("keeps cells beyond the heading, and does not take inline code for a fence", () => {
    const text = "| a | b |\n| - | - |\n| c | d | extra |";
    expect(changeTable(text, text.length - 3, "addRow")!.text).toContain("| c | d | extra |");
    expect(formatAt("```code``` and words\n\nafter", 24, 24).block).toBe("paragraph");
  });

  it("goes on from the same row and column when a table button is pressed again", () => {
    const start = "| a | b | c |\n| - | - | - |\n| 1 | 2 | 3 |\n| 4 | 5 | 6 |\n| 7 | 8 | 9 |";
    const after = (at: string, ...steps: TableStep[]) => {
      let text = start;
      let caret = start.indexOf(at);
      for (const step of steps) {
        const edit = changeTable(text, caret, step)!;
        text = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
        caret = edit.select[0];
      }
      return `${text.slice(0, caret)}^${text.slice(caret)}`.replace(/\n\| -.*/, "");
    };
    expect(after("5", "deleteRow", "deleteRow")).toBe("| a | b | c |\n| 1 | ^2 | 3 |");
    expect(after("2", "deleteColumn", "deleteColumn")).toBe("| a |\n| ^1 |\n| 4 |\n| 7 |");
    expect(after("8", "addRow", "addRow")).toMatch(/\| 7 \| 8 \| 9 \|\n\|  \|  \|  \|\n\|  \| \^ \|  \|$/);
    expect(after("a", "addColumn", "addColumn")).toContain("| a |  | ^ | b | c |");
    expect(after("b", "addRow")).toContain("| a | b | c |\n|  | ^ |  |\n| 1 |");
  });

  it("keeps code as written when a block becomes text or a heading", () => {
    const code = "```sh\n# install\n\nrun it\n```";
    expect(setBlock(code, 8, 8, "paragraph").text).toBe("\\# install\n\nrun it");
    expect(setBlock(code, 8, 8, "h2").text).toBe("## # install\n\n## run it");
    expect(setBlock("- x\n  ```\n  run\n  ```", 12, 12, "h2").text).toBe("  ## run");
  });

  it("selects the words, not the star of their list item", () => {
    const once = toggleMark("* item", 0, 6, "italic")!;
    expect(once).toMatchObject({ text: "* *item*", select: [3, 7] });
    expect(toggleMark(once.text, ...once.select, "italic")!.text).toBe("item");
  });

  it("reads only the passage around the caret in a long essay", () => {
    const text = `${"A plain paragraph of words.\n\n".repeat(20_000)}a **calm** sea`;
    const at = text.length - 8;
    const began = performance.now();
    expect(formatAt(text, at, at).marks.bold).toBe(true);
    expect(performance.now() - began).toBeLessThan(500);
  });
});
