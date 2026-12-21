import fs from "node:fs";
import path from "node:path";
import type { Picture } from "@/features/essays/server/export-parts";
import { webPage } from "@/features/essays/server/web-page";
import { wordFile } from "@/features/essays/server/word";
import type { DocNode } from "@/features/essays/shared/document";
import { fromSource, lossesOf } from "@/features/essays/shared/markdown";
import { png } from "./support/images";
import { browserFor, openTestApp, removeTemporaryRoots } from "./support/library";

afterEach(removeTemporaryRoots);

const NAME = "gate-01234567.png";
const pictures = new Map<string, Picture>([
  [NAME, { bytes: png(3), type: "image/png", width: 3000, height: 10 }],
  ["old-01234567.webp", { bytes: Buffer.from("webp"), type: "image/webp", width: 1, height: 1 }],
]);
const SOURCE = `# Gates

She said **no** & *left* ~~twice~~ with \`<b>\`. [Site](https://example.com/?a=1&b=2) [Bad](javascript:alert)

> “Leave it open.”[^gate]

- one
  1. inner
- two

3. third
4. fourth

- [x] done
- [ ] not yet

| A | B |
| :-- | --: |
| x | y |

![A gate](images/${NAME}) ![Old](images/old-01234567.webp) ![Far](https://example.com/x.png)

\`\`\`
line  one
line two
\`\`\`

---

Again[^gate] and [^none].

<script>alert(1)</script>

[^gate]: A. Vale, *The Orchard Gate*.

[^spare]: Never cited.
`;
const { doc } = fromSource(SOURCE);

/** Read the entries of a ZIP that stores without compression. */
function unzip(bytes: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  for (let at = 0; bytes.readUInt32LE(at) === 0x04034b50;) {
    const [size, nameSize] = [bytes.readUInt32LE(at + 18), bytes.readUInt16LE(at + 26)];
    const start = at + 30 + nameSize;
    files.set(bytes.toString("utf8", at + 30, start), bytes.subarray(start, start + size));
    at = start + size;
  }
  return files;
}

/** Every element closes in order and every character is one XML allows. */
function expectSoundXml(xml: string) {
  const open: string[] = [];
  for (const [, close, name, self] of xml.matchAll(/<(\/?)([\w:]+)(?:\s[^<>]*?)?(\/?)>/g)) {
    if (close) expect(open.pop()).toBe(name);
    else if (!self) open.push(name!);
  }
  expect(open).toEqual([]);

  expect(xml).not.toMatch(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/);
  expect(xml.replace(/<[^<>]+>/g, "").replace(/&(amp|lt|gt|quot);/g, "")).not.toMatch(/[<>&]/);
}

describe("ED-03 a web page of an essay", () => {
  const html = webPage("Gates & <walls>", doc, pictures);

  it("keeps the writing and escapes everything the writer typed", () => {
    expect(html).toContain("<title>Gates &amp; &lt;walls&gt;</title>");
    expect(html).toContain(
      "<strong>no</strong> &amp; <em>left</em> <s>twice</s> with <code>&lt;b&gt;</code>",
    );
    expect(html).toContain('<a href="https://example.com/?a=1&amp;b=2" rel="noreferrer">Site</a>');
    expect(html).toContain('<ol start="3">');
    expect(html).toContain('<td style="text-align: right"><p dir="auto">y</p></td>');
    expect(html).toContain("line  one\nline two");
    // The title takes the first level.
    expect(html).toContain('<h2 dir="auto">Gates</h2>');
  });

  it("holds its pictures, runs no script and loads nothing", () => {
    expect(html).toContain(`alt="A gate" src="data:image/png;base64,`);
    expect(html).toContain("[Image not included: Far]");
    expect(html).not.toMatch(/<script|javascript:|src="http/i);
    expect(html).toContain("default-src 'none'");
  });

  it("numbers footnotes and loses none", () => {
    expect(html.match(/href="#note-1"/g)).toHaveLength(2);
    expect(html.match(/id="ref-1"/g)).toHaveLength(1);
    expect(html).toContain("<em>The Orchard Gate</em>");
    expect(html).toContain("Never cited.");
    expect(html).toContain("[^none]");
  });
});

describe("ED-03 a Word document of an essay", () => {
  const files = unzip(wordFile("Gates & <walls>", doc, pictures));
  const part = (name: string) => files.get(name)!.toString("utf8");
  const main = part("word/document.xml");

  it("is sound XML in every part, and every relation it uses exists", () => {
    for (const [name, bytes] of files) if (/\.(xml|rels)$/.test(name)) expectSoundXml(bytes.toString("utf8"));
    for (const name of ["document", "footnotes"]) {
      const known = [...part(`word/_rels/${name}.xml.rels`).matchAll(/ Id="(\w+)"/g)].map(([, id]) => id);
      const used = [...part(`word/${name}.xml`).matchAll(/ r:(?:id|embed)="(\w+)"/g)].map(([, id]) => id);
      expect(known).toEqual(expect.arrayContaining(used));
    }
    expect(files.has(`word/media/${NAME}`)).toBe(true);
  });

  it("uses Word's own headings, lists, tables and footnotes", () => {
    expect(main).toContain('<w:pStyle w:val="Title"/>');
    expect(main).toContain('<w:pStyle w:val="Heading1"/>');
    expect(main).toMatch(/<w:ilvl w:val="1"\/>/);
    expect(part("word/numbering.xml")).toContain('<w:startOverride w:val="3"/>');
    expect(main).toContain("<w:tbl>");
    // Two references to one entry become two notes, because Word cannot share one.
    expect([...main.matchAll(/<w:footnoteReference w:id="(\d+)"/g)].map(([, id]) => id)).toEqual(["1", "2"]);
    expect(part("word/footnotes.xml").match(/The Orchard Gate/g)).toHaveLength(2);
    expect(main).toContain("Never cited.");
  });

  it("fits wide pictures, names those left out and links only safe addresses", () => {
    expect(main).toContain('cx="5394960"');
    expect(main).toContain("[Image not included: Old]");
    expect(part("word/_rels/document.xml.rels")).not.toContain("javascript");
  });

  it("covers merged table cells and characters XML cannot hold", () => {
    const cell = (text: string, attrs?: DocNode["attrs"]): DocNode => ({
      type: "tableCell",
      attrs,
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    });
    const table: DocNode = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            { type: "tableRow", content: [cell("tall\u0001\ud800", { rowspan: 2, colspan: 2 }), cell("b")] },
            { type: "tableRow", content: [cell("c")] },
          ],
        },
      ],
    };
    const xml = unzip(wordFile("", table, new Map()))
      .get("word/document.xml")!
      .toString("utf8");
    expectSoundXml(xml);
    expect(xml.match(/<w:gridSpan w:val="2"\/><w:vMerge/g)).toHaveLength(2);
    expect(xml.match(/<w:gridCol /g)).toHaveLength(3);
  });

  it("comes from the open text with its stored pictures and is always a download", async () => {
    const app = openTestApp();
    const browse = browserFor(app);
    const essay = (await browse("POST", "/essays", {})).body;
    const { src } = (await browse("POST", `/essays/${essay.id}/images?name=a.png`, png(4))).body;
    const document = {
      v: 1,
      mode: "source",
      content: `Open gate.\n\n![Gate](${src})\n\n![Lost](images/lost-01234567.png)`,
    };
    for (const [format, type, holds] of [
      ["web", "text/html; charset=utf-8", "Open gate."],
      ["word", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "word/media/a-"],
    ] as const) {
      const reply = await browse("POST", "/essays/export", { format, title: "Gate", document });
      expect(reply.status).toBe(200);
      expect(reply.response.headers.get("content-type")).toBe(type);
      expect(reply.response.headers.get("content-disposition")).toBe("attachment");
      expect(reply.response.headers.get("x-missing-images")).toBe("1");
      expect(reply.text).toContain(holds);
    }
    expect((await browse("POST", "/essays/export", { format: "pdf", title: "", document })).status).toBe(400);
    app.close();
  });

  it("can be kept for a check in Word itself", () => {
    const folder = process.env.ESSAYNAUTS_KEEP_EXPORT;
    if (!folder) return;
    fs.writeFileSync(path.join(folder, "gates.docx"), wordFile("Gates & <walls>", doc, pictures));
    fs.writeFileSync(path.join(folder, "gates.html"), webPage("Gates & <walls>", doc, pictures));
  });
});

describe("ED-03 downloads keep every word", () => {
  const read = (source: string) => {
    const parsed = fromSource(source).doc;
    const files = unzip(wordFile("", parsed, new Map()));
    const xml = files.get("word/document.xml")!.toString("utf8");
    expectSoundXml(xml);
    expectSoundXml(files.get("word/footnotes.xml")!.toString("utf8"));
    return { web: webPage("", parsed, new Map()), xml, word: [...files.values()].map(String).join("") };
  };

  it.each([
    ["one footnote refers to another", "Text.[^a]\n\n[^a]: See[^b].\n\n[^b]: Deeper words."],
    ["a footnote only refers to itself", "Text.\n\n[^b]: Deeper words.[^b]"],
    ["two footnotes share a label", "Text.[^a]\n\n[^a]: First.\n\n[^a]: Deeper words."],
  ])("when %s", (_, source) => {
    const { web, word } = read(source);
    expect(web.match(/Deeper words\./g)).toHaveLength(1);
    expect(word.match(/Deeper words\./g)).toHaveLength(1);
  });

  it("names Markdown that has no place in another format", () => {
    const document = (content: string) => ({ v: 1 as const, mode: "source" as const, content });
    expect(lossesOf(document("| A |\n| - |\n| x | lost |"))).toHaveLength(1);
    expect(lossesOf(document("Text.\n\n[site]: https://example.com"))).toHaveLength(1);
    expect(lossesOf(document("Plain *text*."))).toEqual([]);
  });

  it("keeps a list that begins at zero", () => {
    const { web, word } = read("0. none\n1. one");
    expect(web).toContain('start="0"');
    expect(word).toContain('w:val="0"');
  });

  it("leaves an address that Word cannot read as text, and a table that is too wide as lines", () => {
    const bad: DocNode = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "gate", marks: [{ type: "link", attrs: { href: "http://a b[" } }] },
          ],
        },
      ],
    };
    const files = unzip(wordFile("", bad, new Map()));
    expect(files.get("word/document.xml")!.toString()).toContain("gate");
    expect(files.get("word/document.xml")!.toString()).not.toContain("w:hyperlink");
    const row = (text: string) => `|${` ${text} |`.repeat(64)}`;
    const { xml } = read([row("a"), row("-"), row("cell")].join("\n"));
    expect(xml).not.toContain("<w:tbl>");
    expect(xml.match(/cell/g)).toHaveLength(64);
  });

  it("keeps paragraphs of a very wide table apart", () => {
    const say = (text: string): DocNode => ({ type: "paragraph", content: [{ type: "text", text }] });
    const cell = (...content: DocNode[]): DocNode => ({ type: "tableCell", content });
    const cells = [cell(say("one"), say("two")), ...Array.from({ length: 63 }, () => cell(say("x")))];
    const wide = {
      type: "doc",
      content: [{ type: "table", content: [{ type: "tableRow", content: cells }] }],
    };
    const text = unzip(wordFile("", wide, new Map()))
      .get("word/document.xml")!
      .toString();
    expect(text.replace(/<[^>]+>/g, "")).toContain("one two | x");
  });

  it("counts every use of a picture or footnote toward the size limit", () => {
    const limit = 200_000;
    const long = `Text.${"[^a]".repeat(200)}\n\n[^a]: ${"word ".repeat(400)}`;
    expect(() => wordFile("", fromSource(long).doc, new Map(), limit)).toThrow("too large");
    const picture = new Map([[NAME, { ...pictures.get(NAME)!, bytes: Buffer.alloc(10_000) }]]);
    const gallery = fromSource(`![Gate](images/${NAME})\n\n`.repeat(50)).doc;
    expect(() => webPage("", gallery, picture, limit)).toThrow("too large");
    // Word stores a repeated picture once.
    expect(wordFile("", gallery, picture, limit).length).toBeLessThan(limit);
  });
});
