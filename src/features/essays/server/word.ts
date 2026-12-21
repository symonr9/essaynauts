import "server-only";
import { zip } from "@/server/zip";
import { type DocNode, LOCAL_IMAGE, plainText } from "../shared/document";
import { budget, footnotes, MAX_EXPORT_BYTES, type Picture, SAFE_LINK } from "./export-parts";

/** XML allows only some characters. Others, such as a stray control code, would make Word refuse the whole file. */
const escape = (text: string) =>
  text
    .toWellFormed()

    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const SPACES = `${W} xmlns:r="${R}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"`;
const RTL = /^[^\p{L}]*[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u;

export const WORD_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Word measures pictures in units of 1/914,400 inch. Pictures fit an A4 or Letter page. */
const PIXEL = 9525;
const WIDEST = 5.9 * 914_400;
const TALLEST = 8 * 914_400;
/** The deepest list Word can hold. */
const LEVELS = 9;
/** The widest table Word can hold. A wider one becomes lines of text. */
const MAX_COLUMNS = 63;

const STYLES = `${HEAD}<w:styles ${W}>
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:cs="Times New Roman"/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="320"/></w:pPr><w:rPr><w:sz w:val="44"/><w:szCs w:val="44"/></w:rPr></w:style>
${[34, 29, 26, 24, 23, 23]
  .map(
    (size, index) =>
      `<w:style w:type="paragraph" w:styleId="Heading${index + 1}"><w:name w:val="heading ${index + 1}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="320" w:after="120"/><w:outlineLvl w:val="${index}"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`,
  )
  .join("\n")}
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:pBdr><w:left w:val="single" w:sz="12" w:space="10" w:color="999999"/></w:pBdr><w:ind w:left="480"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="20"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="FootnoteText"><w:name w:val="footnote text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="60" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="FootnoteReference"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="1A4F8B"/><w:u w:val="single"/></w:rPr></w:style>
</w:styles>`;

const level = (index: number, format: string, text: string) =>
  `<w:lvl w:ilvl="${index}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${(index + 1) * 480}" w:hanging="360"/></w:pPr></w:lvl>`;
const levels = (make: (index: number) => string) =>
  Array.from({ length: LEVELS }, (_, i) => make(i)).join("");

/** Where a block sits. A list item's first paragraph carries its number. */
interface Place {
  depth: number;
  item?: { list: number; isFirst: boolean };
  style?: string;
  align?: string;
  bold?: boolean;
  /**
   * Pictures and links in a footnote belong to another part of the file. Notes without a place follow the essay, and
   * neither they nor footnotes can hold a footnote.
   */
  part: "document" | "footnotes" | "rest";
}

/** Write a Word document. Footnotes, lists, tables and headings are Word's own, so they can be edited there. */
export function wordFile(
  title: string,
  doc: DocNode,
  pictures: ReadonlyMap<string, Picture>,
  limit = MAX_EXPORT_BYTES,
): Buffer<ArrayBuffer> {
  const notes = footnotes(doc);
  const links = { document: new Map<string, string>(), footnotes: new Map<string, string>() };
  const media = new Map<string, Picture>();
  const lists: { ordered: boolean; start: number }[] = [];
  const written: string[] = [];
  /** Entries that have a place in the file. */
  const placed = new Set<number>();
  const spend = budget(limit);
  let drawings = 0;

  const link = (place: Place["part"], kind: string, target: string) => {
    const part = place === "footnotes" ? "footnotes" : "document";
    const key = `${kind} ${target}`;
    const known = links[part].get(key);
    if (known) return known;
    const id = `rId${links[part].size + 10}`;
    links[part].set(key, id);
    return id;
  };

  const run = (text: string, properties = "") =>
    text
      .split("\n")
      .map(
        (line, index) =>
          `<w:r>${properties && `<w:rPr>${properties}</w:rPr>`}${index ? "<w:br/>" : ""}<w:t xml:space="preserve">${escape(line)}</w:t></w:r>`,
      )
      .join("");

  const drawing = (picture: Picture, name: string, alt: string, part: Place["part"]) => {
    media.set(name, picture);
    const id = link(part, "image", `media/${name}`);
    const scale = Math.min(1, WIDEST / (picture.width * PIXEL), TALLEST / (picture.height * PIXEL));
    const [cx, cy] = [picture.width, picture.height].map((side) =>
      Math.max(1, Math.round(side * PIXEL * scale)),
    );
    const number = ++drawings;
    const about = `id="${number}" name="Picture ${number}" descr="${escape(alt)}"`;
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr ${about}/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr ${about}/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  };

  const inline = (node: DocNode, place: Place, isRtl: boolean): string => {
    if (node.type === "hardBreak") return "<w:r><w:br/></w:r>";
    if (node.type === "image") {
      const alt = String(node.attrs?.alt ?? "");
      const name = LOCAL_IMAGE.exec(String(node.attrs?.src ?? ""))?.[1] ?? "";
      const picture = pictures.get(name);
      // Many versions of Word cannot show WebP.
      if (picture && picture.type !== "image/webp") return drawing(picture, name, alt, place.part);
      return run(`[Image not included${alt && `: ${alt}`}]`, "<w:i/>");
    }
    if (node.type === "footnoteReference") {
      const label = String(node.attrs?.label ?? "");
      const number = notes.numberOf(label);
      if (!number || place.part !== "document") return run(`[${label}]`);
      // Word cannot point two references at one note, so a repeated one gets its own copy.
      const text = note(notes.list[number - 1]!.content, written.length + 1);
      spend(text.length);
      written.push(text);
      placed.add(number);
      return `<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="${written.length}"/></w:r>`;
    }
    const marks = new Map((node.marks ?? []).map((mark) => [mark.type, mark.attrs]));
    const href = String(marks.get("link")?.href ?? "");
    // Word refuses a file with an address it cannot read.
    const isLink = SAFE_LINK.test(href) && URL.canParse(href);
    const isCode = marks.has("code") || node.type === "rawInline";
    // The schema fixes this order.
    const properties = [
      isLink && '<w:rStyle w:val="Hyperlink"/>',
      isCode && '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>',
      (marks.has("bold") || place.bold) && "<w:b/><w:bCs/>",
      marks.has("italic") && "<w:i/><w:iCs/>",
      marks.has("strike") && "<w:strike/>",
      isRtl && "<w:rtl/>",
    ];
    const text = run(node.text ?? String(node.attrs?.value ?? ""), properties.filter(Boolean).join(""));
    return isLink
      ? `<w:hyperlink r:id="${link(place.part, "hyperlink", new URL(href).href)}">${text}</w:hyperlink>`
      : text;
  };

  const paragraph = (nodes: DocNode[], place: Place, more = "") => {
    const isRtl = RTL.test(nodes.map((node) => plainText(node)).join(""));
    const { item, depth } = place;
    // In a right-to-left paragraph Word reads "left" as the side where a line begins.
    const mirrored: Record<string, string> = { left: "right", right: "left" };
    const align = place.align && isRtl ? (mirrored[place.align] ?? place.align) : place.align;
    const properties = [
      place.style && `<w:pStyle w:val="${place.style}"/>`,
      item?.isFirst &&
        `<w:numPr><w:ilvl w:val="${Math.min(depth, LEVELS) - 1}"/><w:numId w:val="${item.list}"/></w:numPr>`,
      more,
      isRtl && "<w:bidi/>",
      item && !item.isFirst && `<w:ind w:left="${Math.min(depth, LEVELS) * 480}"/>`,
      align && `<w:jc w:val="${align}"/>`,
    ].filter(Boolean);
    if (item) item.isFirst = false;
    const content = nodes.map((node) => inline(node, place, isRtl)).join("");
    return `<w:p>${properties.length ? `<w:pPr>${properties.join("")}</w:pPr>` : ""}${content}</w:p>`;
  };
  const lines = (text: string, place: Place) =>
    text
      .split("\n")
      .map((line) => paragraph([{ type: "text", text: line }], { ...place, style: "Code" }))
      .join("");
  const blocks = (nodes: DocNode[] = [], place: Place): string =>
    nodes.map((node) => block(node, place)).join("");

  const list = (node: DocNode, place: Place): string => {
    const isTask = node.type === "taskList";
    if (!isTask) {
      lists.push({ ordered: node.type === "orderedList", start: Number(node.attrs?.start ?? 1) });
    }
    const own = lists.length;
    const depth = place.depth + 1;
    return (node.content ?? [])
      .map((entry) => {
        if (!isTask) return blocks(entry.content, { ...place, depth, item: { list: own, isFirst: true } });
        const mark: DocNode = { type: "text", text: entry.attrs?.checked ? "☑ " : "☐ " };
        const [first, ...rest] = entry.content ?? [];
        const inside = { ...place, depth, item: { list: 0, isFirst: false } };
        const start =
          first?.type === "paragraph"
            ? [{ ...first, content: [mark, ...(first.content ?? [])] }, ...rest]
            : [{ type: "paragraph", content: [mark] }, ...(entry.content ?? [])];
        return blocks(start, inside);
      })
      .join("");
  };

  const table = (node: DocNode, place: Place): string => {
    /** Columns still covered by a cell from an earlier row, with how many rows are left. */
    const covered = new Map<number, { rows: number; span: number }>();
    let widest = 1;
    const rows = (node.content ?? []).map((row) => {
      const cells: string[] = [];
      let column = 0;
      const continued = () => {
        for (let above = covered.get(column); above; above = covered.get(column)) {
          cells.push(`<w:tc><w:tcPr><w:gridSpan w:val="${above.span}"/><w:vMerge/></w:tcPr><w:p/></w:tc>`);
          if (above.rows > 1) covered.set(column, { ...above, rows: above.rows - 1 });
          else covered.delete(column);
          column += above.span;
        }
      };
      for (const cell of row.content ?? []) {
        continued();
        const span = Number(cell.attrs?.colspan) || 1;
        const height = Number(cell.attrs?.rowspan) || 1;
        const isHeader = cell.type === "tableHeader";
        const inside: Place = {
          depth: 0,
          part: place.part,
          bold: isHeader,
          align: typeof cell.attrs?.align === "string" ? cell.attrs.align : undefined,
        };
        const merge = height > 1 ? '<w:vMerge w:val="restart"/>' : "";
        // Word refuses a cell that does not end with a paragraph.
        const content = blocks(cell.content, inside);
        cells.push(
          `<w:tc><w:tcPr><w:gridSpan w:val="${span}"/>${merge}</w:tcPr>${/<\/w:p>$|<w:p\/>$/.test(content) ? content : `${content}<w:p/>`}</w:tc>`,
        );
        if (height > 1) covered.set(column, { rows: height - 1, span });
        column += span;
      }
      continued();
      widest = Math.max(widest, column);
      return `<w:tr>${cells.join("") || "<w:tc><w:p/></w:tc>"}</w:tr>`;
    });
    if (widest > MAX_COLUMNS) {
      return (node.content ?? [])
        .map((row) =>
          paragraph(
            (row.content ?? []).flatMap((cell, index): DocNode[] => [
              ...(index ? [{ type: "text", text: " | " }] : []),
              ...(cell.content ?? []).flatMap((inside, at): DocNode[] => [
                ...(at ? [{ type: "text", text: " " }] : []),
                ...(inside.content ?? []),
              ]),
            ]),
            place,
          ),
        )
        .join("");
    }
    const edges = ["top", "left", "bottom", "right", "insideH", "insideV"]
      .map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`)
      .join("");
    const grid = `<w:gridCol w:w="${Math.floor(9000 / widest)}"/>`.repeat(widest);
    // A paragraph after the table keeps two tables from joining.
    return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>${edges}</w:tblBorders></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rows.join("")}</w:tbl><w:p/>`;
  };

  function block(node: DocNode, place: Place): string {
    switch (node.type) {
      case "paragraph":
        return node.content?.length || place.item?.isFirst ? paragraph(node.content ?? [], place) : "";
      case "heading":
        return paragraph(node.content ?? [], {
          ...place,
          style: `Heading${Math.min(6, Number(node.attrs?.level) || 1)}`,
        });
      case "blockquote":
        return blocks(node.content, { ...place, style: "Quote" });
      case "codeBlock":
        return lines(plainText(node), place);
      case "rawBlock":
        return lines(String(node.attrs?.value ?? ""), place);
      case "horizontalRule":
        return paragraph(
          [],
          place,
          '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="999999"/></w:pBdr>',
        );
      case "bulletList":
      case "orderedList":
      case "taskList":
        return list(node, place);
      case "table":
        return node.content?.length ? table(node, place) : "";
      default:
        return "";
    }
  }

  function note(content: DocNode[], id: number): string {
    const mark = '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r>';
    const body = blocks(content, { depth: 0, style: "FootnoteText", part: "footnotes" }) || "<w:p/>";
    // Put the number at the start of the first paragraph, after its properties.
    const numbered = /^<w:p>(<w:pPr>.*?<\/w:pPr>)?/.test(body)
      ? body.replace(/^<w:p>(<w:pPr>.*?<\/w:pPr>)?/, (start) => `${start}${mark}${run(" ")}`)
      : `<w:p>${mark}</w:p>${body}`;
    return `<w:footnote w:id="${id}">${numbered.replace(/^<w:p\/>/, `<w:p>${mark}</w:p>`)}</w:footnote>`;
  }

  const place: Place = { depth: 0, part: "document" };
  const heading = title ? paragraph([{ type: "text", text: title }], { ...place, style: "Title" }) : "";
  const text = blocks(doc.content, place);
  // An entry that the text never refers to has no place in it, so it follows the essay under its label.
  const rest = notes.list
    .filter(({ number }) => !placed.has(number))
    .map(({ label, content }) => {
      const mark: DocNode = { type: "text", text: `[${label}] ` };
      const [first, ...others] = content;
      const labelled =
        first?.type === "paragraph"
          ? [{ ...first, content: [mark, ...(first.content ?? [])] }, ...others]
          : [{ type: "paragraph", content: [mark] }, ...content];
      return blocks(labelled, { ...place, style: "FootnoteText", part: "rest" });
    })
    .join("");

  const relationships = (part: keyof typeof links, fixed = "") =>
    Buffer.from(
      `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${fixed}${[
        ...links[part],
      ]
        .map(([key, id]) => {
          const [kind, target] = [key.slice(0, key.indexOf(" ")), key.slice(key.indexOf(" ") + 1)];
          const mode = kind === "hyperlink" ? ' TargetMode="External"' : "";
          return `<Relationship Id="${id}" Type="${R}/${kind}" Target="${escape(target)}"${mode}/>`;
        })
        .join("")}</Relationships>`,
    );
  const type = (name: string, kind: string) =>
    `<Override PartName="/word/${name}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml"/>`;
  const numbering = [
    `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${levels((i) => level(i, "bullet", "•"))}</w:abstractNum>`,
    `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${levels((i) => level(i, "decimal", `%${i + 1}.`))}</w:abstractNum>`,
    ...lists.map(({ ordered, start }, index) => {
      const restart = levels(
        (i) => `<w:lvlOverride w:ilvl="${i}"><w:startOverride w:val="${start}"/></w:lvlOverride>`,
      );
      return `<w:num w:numId="${index + 1}"><w:abstractNumId w:val="${ordered ? 1 : 0}"/>${ordered ? restart : ""}</w:num>`;
    }),
  ].join("");
  const separator = (id: number, kind: string, mark: string) =>
    `<w:footnote w:type="${kind}" w:id="${id}"><w:p><w:r><w:${mark}/></w:r></w:p></w:footnote>`;

  return zip([
    {
      name: "[Content_Types].xml",
      bytes: Buffer.from(
        `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/>${type("document", "document.main")}${type("styles", "styles")}${type("numbering", "numbering")}${type("footnotes", "footnotes")}</Types>`,
      ),
    },
    {
      name: "_rels/.rels",
      bytes: Buffer.from(
        `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`,
      ),
    },
    {
      name: "word/document.xml",
      bytes: Buffer.from(
        `${HEAD}<w:document ${SPACES}><w:body>${heading}${text}${rest}<w:sectPr><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
      ),
    },
    {
      name: "word/_rels/document.xml.rels",
      bytes: relationships(
        "document",
        ["styles", "numbering", "footnotes"]
          .map(
            (name, index) => `<Relationship Id="rId${index + 1}" Type="${R}/${name}" Target="${name}.xml"/>`,
          )
          .join(""),
      ),
    },
    { name: "word/styles.xml", bytes: Buffer.from(STYLES) },
    {
      name: "word/numbering.xml",
      bytes: Buffer.from(`${HEAD}<w:numbering ${W}>${numbering}</w:numbering>`),
    },
    {
      name: "word/footnotes.xml",
      bytes: Buffer.from(
        `${HEAD}<w:footnotes ${SPACES}>${separator(-1, "separator", "separator")}${separator(0, "continuationSeparator", "continuationSeparator")}${written.join("")}</w:footnotes>`,
      ),
    },
    { name: "word/_rels/footnotes.xml.rels", bytes: relationships("footnotes") },
    ...[...media].map(([name, { bytes }]) => ({ name: `word/media/${name}`, bytes })),
  ]);
}
