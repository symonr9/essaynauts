import type { Image, Nodes, Parent } from "mdast";
import { parse } from "./markdown";

/** One change to Markdown text, and what is selected after it. */
export interface TextEdit {
  start: number;
  end: number;
  text: string;
  select: [number, number];
}
export type InlineMark = "bold" | "italic" | "strike" | "code";
export type ListKind = "bulletList" | "orderedList" | "taskList";
export type LineKind = ListKind | "blockquote";

/** What the text at the selection already is, for the toolbar. */
export interface TextFormat {
  marks: Record<InlineMark, boolean>;
  link: string | null;
  lines: Record<LineKind, boolean>;
  table: boolean;
  /** "paragraph", "codeBlock" or a heading such as "h2". */
  block: string;
}

const FENCE: Record<InlineMark, string> = { bold: "**", italic: "*", strike: "~~", code: "`" };
const NODE: Record<InlineMark, string> = {
  bold: "strong",
  italic: "emphasis",
  strike: "delete",
  code: "inlineCode",
};
/** The part of a line before its words: indents, quotation signs, one list marker and one heading marker. */
const LEAD = /^(\s*(?:>\s?)*)((?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?)?(#{1,6}\s+)?/;
const TASK = /^[-*+]\s+\[[ xX]\]\s/;

const lineStart = (text: string, at: number) => text.lastIndexOf("\n", at - 1) + 1;
const lineEnd = (text: string, at: number) => {
  const end = text.indexOf("\n", at);
  return end < 0 ? text.length : end;
};

/** The lines of the open code fence around a place, if there is one. */
function fenceAt(text: string, at: number): { start: number; end: number } | null {
  let open: { start: number; mark: string } | null = null;
  for (let start = 0; start <= text.length;) {
    const end = lineEnd(text, start);
    // A backtick later on the line makes it inline code, not a fence.
    const mark = /^ {0,3}(`{3,}(?![^\n]*`)|~{3,})/.exec(text.slice(start, end))?.[1];
    if (mark && !open) open = { start, mark };
    else if (mark && open && mark[0] === open.mark[0] && mark.length >= open.mark.length) {
      if (at >= open.start && at <= end) return { start: open.start, end };
      open = null;
    }
    if (!open && start > at) return null;
    start = end + 1;
  }
  return open && at >= open.start ? { start: open.start, end: text.length } : null;
}

/** The lines around a selection up to the nearest blank ones, so a long essay is never read again for one key press. */
function passageAt(text: string, start: number, end: number): { from: number; to: number } {
  let from = lineStart(text, start);
  while (from > 0) {
    const above = lineStart(text, from - 1);
    if (!text.slice(above, from).trim()) break;
    from = above;
  }
  let to = lineEnd(text, end);
  while (to < text.length) {
    const next = lineEnd(text, to + 1);
    if (!text.slice(to, next).trim()) break;
    to = next;
  }
  return { from, to };
}

/** Every Markdown node around the whole selection, outermost first, at its place in the full text. */
function around(text: string, start: number, end: number): { node: Nodes; start: number; end: number }[] {
  const { from, to } = passageAt(text, start, end);
  const found: { node: Nodes; start: number; end: number }[] = [];
  let tree: Nodes;
  try {
    tree = parse(text.slice(from, to));
  } catch (error) {
    // Text nested beyond what can be read still takes typing. Its buttons just show nothing as chosen.
    if (error instanceof RangeError) return [];
    throw error;
  }
  const visit = (parent: Parent) => {
    for (const node of parent.children) {
      const place = { start: node.position!.start.offset! + from, end: node.position!.end.offset! + from };
      if (place.start > start || place.end < end) continue;
      found.push({ node, ...place });
      if ("children" in node) visit(node as Parent);
      return;
    }
  };
  visit(tree as Parent);
  return found;
}

/** The words a mark surrounds, without its own signs. */
function inside(item: { node: Nodes; start: number; end: number }, text: string): [number, number] {
  const source = text.slice(item.start, item.end);
  const signs = item.node.type === "inlineCode" ? /^`+/.exec(source)![0].length : null;
  const size = signs ?? (item.node.type === "emphasis" ? 1 : 2);
  return [item.start + size, item.end - size];
}

export function formatAt(text: string, start: number, end: number): TextFormat {
  const code = fenceAt(text, start);
  const nodes = code ? [] : around(text, start, end);
  const has = (type: string) => nodes.some(({ node }) => node.type === type);
  const list = nodes.findLast(({ node }) => node.type === "list")?.node;
  const item = nodes.findLast(({ node }) => node.type === "listItem")?.node;
  // Several selected items sit in one list, with no single item around them.
  const items = item?.type === "listItem" ? [item] : list?.type === "list" ? list.children : [];
  const isTask = items.length > 0 && items.every((one) => typeof one.checked === "boolean");
  const isOrdered = list?.type === "list" && Boolean(list.ordered);
  const heading = nodes.find(({ node }) => node.type === "heading")?.node;
  const link = nodes.findLast(({ node }) => node.type === "link")?.node;
  return {
    marks: {
      bold: has("strong"),
      italic: has("emphasis"),
      strike: has("delete"),
      code: has("inlineCode"),
    },
    link: link?.type === "link" ? link.url : null,
    lines: {
      blockquote: has("blockquote"),
      taskList: isTask,
      orderedList: Boolean(list) && isOrdered && !isTask,
      bulletList: Boolean(list) && !isOrdered && !isTask,
    },
    table: has("table"),
    block: code ? "codeBlock" : heading?.type === "heading" ? `h${heading.depth}` : "paragraph",
  };
}

/** One star is italic, two are bold and three are both, so the whole run decides what is there. */
const runHas = (run: number, sign: string) => (sign === "*" ? run % 2 === 1 : run >= sign.length);
function signsBefore(text: string, at: number, sign: string): boolean {
  let run = 0;
  while (text[at - 1 - run] === sign[0]) run++;
  return runHas(run, sign);
}
function signsAfter(text: string, at: number, sign: string): boolean {
  let run = 0;
  while (text[at + run] === sign[0]) run++;
  return runHas(run, sign);
}
/** The words of a line that one mark covers from end to end, or null. */
function unmarked(body: string, sign: string): string | null {
  if (body.length <= 2 * sign.length) return null;
  if (!signsAfter(body, 0, sign) || !signsBefore(body, body.length, sign)) return null;
  const words = body.slice(sign.length, -sign.length);
  const inner = words.replace(/^[*~`]+|[*~`]+$/g, "");
  return inner && !inner.includes(sign[0]!) ? words : null;
}

/** Add or remove a mark. Several lines are marked one by one, because a mark cannot cross from one block to another. */
export function toggleMark(text: string, start: number, end: number, mark: InlineMark): TextEdit | null {
  if (fenceAt(text, start)) return null;
  const sign = FENCE[mark];
  const present = around(text, start, end).findLast(({ node }) => node.type === NODE[mark]);
  if (present) {
    const [from, to] = inside(present, text);
    const size = from - present.start;
    const keep = (at: number) => Math.min(Math.max(at, from), to) - size;
    return {
      start: present.start,
      end: present.end,
      text: text.slice(from, to),
      select: [keep(start), keep(end)],
    };
  }
  // A second press on a pair of signs with nothing between them takes them away again.
  const isPair = start === end && signsBefore(text, start, sign) && signsAfter(text, end, sign);
  if (isPair) {
    const at = start - sign.length;
    return { start: at, end: end + sign.length, text: "", select: [at, at] };
  }
  if (start === end) {
    // A caret inside a word marks the whole word.
    const isLetter = (at: number) => /[\p{L}\p{N}\p{M}'’]/u.test(text[at] ?? "");
    let [from, to] = [start, end];
    while (isLetter(from - 1)) from--;
    while (isLetter(to)) to++;
    if (from === start || to === end) [from, to] = [start, end];
    const at = start + sign.length;
    return { start: from, end: to, text: sign + text.slice(from, to) + sign, select: [at, at] };
  }
  const parts = text
    .slice(start, end)
    .split("\n")
    .map((line, index) => {
      // Markers at the start of a line stay outside, and so do spaces at either end.
      const lead = index || start === lineStart(text, start) ? LEAD.exec(line)![0].length : 0;
      const body = line.slice(lead).trim();
      const gap = lead + line.slice(lead).indexOf(body);
      return { before: line.slice(0, gap), body, after: line.slice(gap + body.length) };
    });
  // When every line has the mark already, a second press takes it away. Otherwise only the others get it.
  const written = parts.filter(({ body }) => body);
  const isOn =
    parts.length > 1 && written.length > 0 && written.every(({ body }) => unmarked(body, sign) !== null);
  const marked = parts
    .map(({ before, body, after }) => {
      if (!body) return before + after;
      const bare = parts.length > 1 ? unmarked(body, sign) : null;
      return before + (isOn ? bare : bare === null ? sign + body + sign : body) + after;
    })
    .join("\n");
  const single = !marked.includes("\n");
  const first = start + parts[0]!.before.length + sign.length;
  return {
    start,
    end,
    text: marked,
    select:
      single && written.length ? [first, first + parts[0]!.body.length] : [start, start + marked.length],
  };
}

/** Change every selected line. The selection covers the same lines afterwards. */
function mapLines(
  text: string,
  start: number,
  end: number,
  change: (line: string, index: number) => string,
): TextEdit {
  const from = lineStart(text, start);
  const to = lineEnd(text, end > start && text[end - 1] === "\n" ? end - 1 : end);
  const lines = text.slice(from, to).split("\n");
  // Blank lines between others stay blank, and a single empty line can become the start of a list.
  const next = lines.map((line, index) => (line.trim() || lines.length === 1 ? change(line, index) : line));
  const result = next.join("\n");
  const moved = start + next[0]!.length - lines[0]!.length;
  return {
    start: from,
    end: to,
    text: result,
    select:
      start === end
        ? (Array(2).fill(Math.max(from, moved)) as [number, number])
        : [from, from + result.length],
  };
}

export function toggleLines(text: string, start: number, end: number, kind: LineKind): TextEdit | null {
  if (fenceAt(text, start)) return null;
  const on = formatAt(text, start, end).lines[kind];
  if (kind === "blockquote") {
    return mapLines(text, start, end, (line) => (on ? line.replace(/^(\s*)>\s?/, "$1") : `> ${line}`));
  }
  let number = 0;
  return mapLines(text, start, end, (line) => {
    const [, indent = "", marker = ""] = LEAD.exec(line)!;
    const words = line.slice(indent.length + marker.length);
    if (on) return indent + words;
    const checked = TASK.test(marker) && /\[[xX]\]/.test(marker);
    const sign = { bulletList: "- ", orderedList: `${++number}. `, taskList: checked ? "- [x] " : "- [ ] " }[
      kind
    ];
    return indent + sign + words;
  });
}

/** Make the selected lines normal text, a heading or a code block. */
export function setBlock(text: string, start: number, end: number, block: string): TextEdit {
  const code = fenceAt(text, start);
  if (block === "codeBlock") {
    if (code) return { start, end: start, text: "", select: [start, end] };
    const from = lineStart(text, start);
    const to = lineEnd(text, end);
    const body = text.slice(from, to);
    return {
      start: from,
      end: to,
      text: `\`\`\`\n${body}\n\`\`\``,
      select: [start + 4, end + 4],
    };
  }
  if (code) {
    const lines = text.slice(code.start, code.end).split("\n");
    const isClosed = lines.length > 1 && /^ {0,3}(`{3,}|~{3,})\s*$/.test(lines.at(-1)!);
    const body = lines.slice(1, isClosed ? -1 : undefined);
    // The code stays as it was written. A number sign that began a comment must not turn it into a heading.
    const plain = (line: string) =>
      block === "paragraph"
        ? line.replace(/^( {0,3})(#{1,6}(?:\s|$))/, "$1\\$2")
        : line.replace(/^ {0,3}/, (indent) => indent + heading("", block));
    const result = body.map((line) => (line.trim() ? plain(line) : line)).join("\n");
    return {
      start: code.start,
      end: code.end,
      text: result,
      select: [code.start, code.start + result.length],
    };
  }
  return mapLines(text, start, end, (line) => heading(line, block));
}

function heading(line: string, block: string): string {
  const [, indent = "", marker = "", old = ""] = LEAD.exec(line)!;
  const words = line.slice(indent.length + marker.length + old.length);
  return `${indent}${marker}${block === "paragraph" ? "" : `${"#".repeat(Number(block[1]))} `}${words}`;
}

const LINK_TEXT = /[[\]\\]/g;
/** An address in angle brackets may hold spaces and parentheses. */
const address = (href: string) =>
  /[\s()<>]/.test(href) ? `<${href.replace(/[<>\n]/g, encodeURIComponent)}>` : href;

/** Add, change or remove a link. An empty address removes it and keeps the words. */
export function setLink(text: string, start: number, end: number, href: string): TextEdit {
  const present = around(text, start, end).findLast(({ node }) => node.type === "link");
  const from = present?.start ?? start;
  const to = present?.end ?? end;
  let words = text.slice(from, to);
  if (present) {
    const { children } = present.node as Parent;
    const shift = present.start - present.node.position!.start.offset!;
    words = children.length
      ? text.slice(
          children[0]!.position!.start.offset! + shift,
          children.at(-1)!.position!.end.offset! + shift,
        )
      : "";
  }
  const label = words || href.replace(LINK_TEXT, "\\$&");
  const result = href ? `[${label}](${address(href)})` : words;
  return {
    start: from,
    end: to,
    text: result,
    select: Array(2).fill(from + result.length) as [number, number],
  };
}

/** The image that is selected, or that the caret is in. A caret beside an image is not in it. */
export function imageAt(text: string, start: number, end: number) {
  const present = around(text, start, end).findLast(({ node }) => node.type === "image");
  if (!present || (start === end && (start <= present.start || end >= present.end))) return null;
  const { url, alt, title } = present.node as Image;
  return { start: present.start, end: present.end, src: url, alt: alt ?? "", title: title ?? null };
}

export function insertImage(
  start: number,
  end: number,
  src: string,
  alt: string,
  title: string | null = null,
): TextEdit {
  const caption = title ? ` "${title.replace(/["\\]/g, "\\$&")}"` : "";
  const result = `![${alt.replace(LINK_TEXT, "\\$&").replace(/\s+/g, " ")}](${address(src)}${caption})`;
  return { start, end, text: result, select: Array(2).fill(start + result.length) as [number, number] };
}

/** A table starts on a line of its own, after a blank one. */
export function insertTable(text: string, at: number): TextEdit {
  const end = lineEnd(text, at);
  const isBlank = !text.slice(lineStart(text, at), end).trim();
  const place = isBlank ? lineStart(text, at) : end;
  const before = text.slice(0, place);
  const gap = !before.trim() || /\n[ \t]*\n$/.test(before) ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const after = text.slice(end).startsWith("\n\n") ? "" : "\n";
  const words = "Heading";
  const table = `| ${words} | Heading |\n| --- | --- |\n|  |  |\n|  |  |\n${after}`;
  const from = place + gap.length + 2;
  return { start: place, end, text: gap + table, select: [from, from + words.length] };
}

/** Put a reference at the cursor and its note at the end, where the writer continues. */
export function insertFootnote(text: string, at: number, label: string): TextEdit {
  const rest = text.slice(at).replace(/\n*$/, "");
  const result = `[^${label}]${rest}\n\n[^${label}]: `;
  return {
    start: at,
    end: text.length,
    text: result,
    select: Array(2).fill(at + result.length) as [number, number],
  };
}

/** Return at the end of a list item or quotation begins the next one, and on an empty one ends it. */
export function continueLine(text: string, at: number): TextEdit | null {
  if (fenceAt(text, at)) return null;
  const from = lineStart(text, at);
  const line = text.slice(from, lineEnd(text, at));
  const [, indent = "", marker = ""] = LEAD.exec(line)!;
  const lead = indent + marker;
  if (!lead.trim() || at < from + lead.length) return null;
  if (line.trim() === lead.trim()) {
    return { start: from, end: from + line.length, text: "", select: [from, from] };
  }
  const number = /^\d+/.exec(marker)?.[0];
  const next = number
    ? marker.replace(number, String(Number(number) + 1))
    : marker.replace(/\[[xX]\]/, "[ ]");
  const result = `\n${indent}${next}`;
  return { start: at, end: at, text: result, select: Array(2).fill(at + result.length) as [number, number] };
}

export type TableStep = "addRow" | "addColumn" | "deleteRow" | "deleteColumn" | "deleteTable";

/** Change the table around the caret. Its cells keep their Markdown exactly as written. */
export function changeTable(text: string, at: number, step: TableStep): TextEdit | null {
  const place = around(text, at, at).findLast(({ node }) => node.type === "table");
  if (place?.node.type !== "table") return null;
  const { node, start, end } = place;
  if (step === "deleteTable") return { start, end, text: "", select: [start, start] };
  const shift = start - node.position!.start.offset!;
  const align = [...(node.align ?? [])];
  let row = 0;
  let column = 0;
  const rows = node.children.map((line, rowAt) => {
    if (line.position!.start.offset! + shift <= at) [row, column] = [rowAt, 0];
    // A row can hold more cells than the heading names. They stay.
    return Array.from({ length: Math.max(align.length, line.children.length) }, (_, cellAt) => {
      const cell = line.children[cellAt];
      if (!cell) return "";
      if (rowAt === row && cell.position!.start.offset! + shift <= at) column = cellAt;
      const first = cell.children[0]?.position!.start.offset;
      return first === undefined
        ? ""
        : text.slice(first + shift, cell.children.at(-1)!.position!.end.offset! + shift);
    });
  });
  if (step === "addRow")
    rows.splice(
      row + 1,
      0,
      align.map(() => ""),
    );
  if (step === "addColumn") {
    align.splice(column + 1, 0, null);
    for (const cells of rows) cells.splice(column + 1, 0, "");
  }
  if (step === "deleteRow") {
    rows.splice(row, 1);
    if (!rows.length) return { start, end, text: "", select: [start, start] };
  }
  if (step === "deleteColumn") {
    align.splice(column, 1);
    for (const cells of rows) cells.splice(column, 1);
    if (!align.length) return { start, end, text: "", select: [start, start] };
  }
  const rule = align.map(
    (side) => ({ left: ":--", right: "--:", center: ":-:", none: "---" })[side ?? "none"],
  );
  // Lines after the first keep the quotation signs or the indent that hold the table in place.
  const lead = text.slice(lineStart(text, start), start).replace(/[^>\s]/g, " ");
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  const lines = [line(rows[0]!), line(rule), ...rows.slice(1).map(line)];
  const result = lines.join(`\n${lead}`);
  // The caret stays in its row and column, or moves into the new one, so the next press goes on from there.
  const toRow = Math.min(step === "addRow" ? row + 1 : row, rows.length - 1);
  const cells = rows[toRow]!;
  const toColumn = Math.min(step === "addColumn" ? column + 1 : column, cells.length - 1);
  const above = lines.slice(0, toRow && toRow + 1);
  const caret =
    start +
    above.reduce((sum, one) => sum + one.length + 1 + lead.length, 0) +
    cells.slice(0, toColumn).reduce((sum, one) => sum + one.length + 3, 2);
  return { start, end, text: result, select: [caret, caret] };
}
