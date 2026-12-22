import { isEssayDocument, type DocNode } from "@/features/essays/shared/document";
import { asDoc, fromSource, switchMode, toMarkdown } from "@/features/essays/shared/markdown";

// Pasted or typed text can be hostile or simply unusual. It must neither vanish nor stop the application.

const source = (content: string) => ({ v: 1, mode: "source", content }) as const;

describe("ED-08 nothing disappears without a word", () => {
  it.each([
    ["an unused link address", "Text.\n\n[later]: https://example.test"],
    ["a repeated link address", "[a]\n\n[a]: https://one.test\n[a]: https://two.test"],
    ["table cells beyond the header", "| A |\n| --- |\n| one | two |"],
    ["a list that mixes tasks with others", "- [ ] a\n- b"],
  ])("reports %s", (_, text) => {
    expect(switchMode(source(text)).issues.map(({ kind }) => kind)).toEqual(["removed"]);
  });

  it("uses a link address written inside a quotation", () => {
    const { doc, issues } = fromSource(
      "> [a] and ![b]\n>\n> [a]: https://example.test\n> [b]: images/gate.png",
    );
    expect(toMarkdown(doc)).toContain("[a](https://example.test)");
    expect(toMarkdown(doc)).toContain("![b](images/gate.png)");
    expect(issues).toEqual([]);
  });

  it("keeps deeply nested text in source mode instead of making an essay that cannot be saved", () => {
    for (const depth of [40, 61, 400]) {
      const { document, issues } = switchMode(source(`${">".repeat(depth)} deep`));
      expect(isEssayDocument(document) || issues.some((issue) => issue.kind === "blocked")).toBe(true);
    }
  });
});

describe("SCALE limits on unusual text", () => {
  const time = (work: () => unknown) => {
    const began = performance.now();
    work();
    return performance.now() - began;
  };

  it("reads repeated footnote openings without a quadratic scan", () => {
    time(() => asDoc(source("[^".repeat(2_000))));
    expect(time(() => asDoc(source("[^".repeat(20_000))))).toBeLessThan(3_000);
  });

  it("survives extreme nesting", () => {
    expect(() => asDoc(source(`${">".repeat(5_000)} deep`))).not.toThrow();
  });

  it("refuses table values that could exhaust memory or add styles", () => {
    const cell = (attrs: object): DocNode => ({
      type: "doc",
      content: [
        {
          type: "table",
          content: [{ type: "tableRow", content: [{ type: "tableCell", attrs: { ...attrs } }] }],
        },
      ],
    });
    const accepts = (attrs: object) => isEssayDocument({ v: 1, mode: "visual", content: cell(attrs) });
    expect(accepts({ align: "center", colspan: 2, rowspan: 1 })).toBe(true);
    expect(accepts({ align: null })).toBe(true);
    expect(accepts({ align: "left;position:fixed" })).toBe(false);
    expect(accepts({ colspan: 5_000_000 })).toBe(false);
    expect(accepts({ rowspan: -1 })).toBe(false);
  });
});
