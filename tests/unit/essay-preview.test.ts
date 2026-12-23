import { PREVIEW_LENGTH, previewOf } from "@/features/essays/server/essays";

const visual = (...paragraphs: string[]) =>
  JSON.stringify({
    v: 1,
    mode: "visual",
    content: {
      type: "doc",
      content: paragraphs.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
    },
  });

describe("ESSAY-PREVIEW the start of an essay on its card", () => {
  it("joins the first paragraphs of a visual essay", () => {
    expect(previewOf(visual("The tide came in.", 'It went "out" again.'))).toBe(
      'The tide came in. It went "out" again.',
    );
  });

  it("strips Markdown from an essay written in source mode", () => {
    const stored = JSON.stringify({
      v: 1,
      mode: "source",
      content: "# A title\n\nSome **bold** [link](https://x.test) here.",
    });
    expect(previewOf(stored)).toBe("A title Some bold link here.");
  });

  it("cuts a long essay short, and copes with a saved copy read only in part", () => {
    const long = visual("word ".repeat(400));
    expect(previewOf(long).length).toBeLessThanOrEqual(PREVIEW_LENGTH + 1);
    expect(previewOf(long).endsWith("…")).toBe(true);
    // The read can stop in the middle of an escape or a paragraph.
    const cut = JSON.stringify({ v: 1, mode: "source", content: "Ends with \u00e9 and \\" }).slice(0, -6);
    expect(() => previewOf(cut)).not.toThrow();
    expect(previewOf(visual("Kept.", "Lost")).slice(0, 5)).toBe("Kept.");
    expect(previewOf(visual("Kept.", "Lost paragraph").slice(0, -12))).toBe("Kept.");
  });

  it("keeps a backslash the writer typed and drops only an escape that was cut off", () => {
    const source = (content: string) => JSON.stringify({ v: 1, mode: "source", content });
    expect(previewOf(source("C:\\"))).toBe("C:\\");
    expect(previewOf(visual("Ends in \\", "Next"))).toBe("Ends in \\ Next");
    expect(previewOf(source("A path \\u12 here"))).toBe("A path \\u12 here");
    expect(previewOf('{"v":1,"mode":"source","content":"Caf\\u00')).toBe("Caf");
    expect(previewOf('{"v":1,"mode":"source","content":"Ends \\')).toBe("Ends");
  });

  it("shows nothing for an empty or unreadable copy", () => {
    expect(previewOf(visual())).toBe("");
    expect(previewOf("not json")).toBe("");
  });
});
