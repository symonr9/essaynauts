import type { Definition, Nodes, PhrasingContent, Root, RootContent, Table } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFootnoteFromMarkdown, gfmFootnoteToMarkdown } from "mdast-util-gfm-footnote";
import { gfmStrikethroughFromMarkdown, gfmStrikethroughToMarkdown } from "mdast-util-gfm-strikethrough";
import { gfmTableFromMarkdown, gfmTableToMarkdown } from "mdast-util-gfm-table";
import { gfmTaskListItemFromMarkdown, gfmTaskListItemToMarkdown } from "mdast-util-gfm-task-list-item";
import { toMarkdown as serialize } from "mdast-util-to-markdown";
import { gfmFootnote } from "micromark-extension-gfm-footnote";
import { gfmStrikethrough } from "micromark-extension-gfm-strikethrough";
import { gfmTable } from "micromark-extension-gfm-table";
import { gfmTaskListItem } from "micromark-extension-gfm-task-list-item";
import { type DocNode, type EssayDocument, isEssayDocument, MAX_SPAN, plainText, walk } from "./document";

// Visual to Markdown

type Mark = NonNullable<DocNode["marks"]>[number];
const sameMark = (a: Mark, b: Mark) =>
  a.type === b.type && JSON.stringify(a.attrs ?? {}) === JSON.stringify(b.attrs ?? {});
const textOrNull = (value: unknown) => (typeof value === "string" && value ? value : null);

function markNode(mark: Mark, children: PhrasingContent[]): PhrasingContent {
  if (mark.type === "bold") return { type: "strong", children };
  if (mark.type === "italic") return { type: "emphasis", children };
  if (mark.type === "strike") return { type: "delete", children };
  return {
    type: "link",
    url: String(mark.attrs?.href ?? ""),
    title: textOrNull(mark.attrs?.title),
    children,
  } as PhrasingContent;
}

/** Turn flat text with marks into nested Markdown nodes. */
function inlineToMdast(nodes: DocNode[], inCell: boolean): PhrasingContent[] {
  const result: PhrasingContent[] = [];
  for (let index = 0; index < nodes.length;) {
    const node = nodes[index]!;
    const marks = (node.marks ?? []).filter((mark) => mark.type !== "code");
    if (marks.length) {
      // Open the mark that covers the most neighbors first, so ranges nest instead of crossing.
      const reach = (mark: Mark) => {
        let end = index;
        while (nodes[end]?.marks?.some((other) => sameMark(other, mark))) end++;
        return end;
      };
      const mark = marks.reduce((best, next) => (reach(next) > reach(best) ? next : best));
      const end = reach(mark);
      const inner = nodes
        .slice(index, end)
        .map((item) => ({ ...item, marks: item.marks!.filter((other) => !sameMark(other, mark)) }));
      result.push(markNode(mark, inlineToMdast(inner, inCell)));
      index = end;
      continue;
    }
    index++;
    if (node.type === "text") {
      const code = node.marks?.some((mark) => mark.type === "code");
      result.push({ type: code ? "inlineCode" : "text", value: node.text ?? "" });
    } else if (node.type === "hardBreak") {
      // A table row is one line of source, so a break inside it needs its HTML form.
      result.push(inCell ? { type: "html", value: "<br>" } : { type: "break" });
    } else if (node.type === "image") {
      result.push({
        type: "image",
        url: String(node.attrs?.src ?? ""),
        alt: String(node.attrs?.alt ?? ""),
        title: textOrNull(node.attrs?.title),
      });
    } else if (node.type === "footnoteReference") {
      const label = String(node.attrs?.label ?? "");
      result.push({ type: "footnoteReference", identifier: label.toLowerCase(), label });
    } else {
      result.push({ type: "html", value: String(node.attrs?.value ?? "") });
    }
  }
  return result;
}

function tableToMdast(node: DocNode): Table {
  const rows = (node.content ?? []).map((row) =>
    // Markdown has no merged cells. Keep the text in the first one and leave the others empty.
    (row.content ?? []).flatMap((cell) => [
      cell,
      ...Array.from({ length: Math.min(Number(cell.attrs?.colspan) || 1, MAX_SPAN) - 1 }, (): DocNode => ({
        type: "tableCell",
      })),
    ]),
  );
  const align = (rows[0] ?? []).map(
    (cell) => (cell.attrs?.align as "left" | "right" | "center" | null | undefined) ?? null,
  );
  return {
    type: "table",
    align,
    children: rows.map((cells) => ({
      type: "tableRow",
      children: cells.map((cell) => ({
        type: "tableCell",
        children: (cell.content ?? []).flatMap((block, index) => [
          ...(index ? [{ type: "html", value: "<br>" } as const] : []),
          ...inlineToMdast(block.content ?? [], true),
        ]),
      })),
    })),
  };
}

function blocksToMdast(nodes: DocNode[] = []): RootContent[] {
  return nodes.flatMap((node): RootContent[] => {
    const children = () => blocksToMdast(node.content) as never[];
    const inline = () => inlineToMdast(node.content ?? [], false);
    switch (node.type) {
      case "paragraph":
        return node.content?.length ? [{ type: "paragraph", children: inline() }] : [];
      case "heading":
        return [{ type: "heading", depth: Number(node.attrs?.level ?? 1) as 1, children: inline() }];
      case "blockquote":
        return [{ type: "blockquote", children: children() }];
      case "codeBlock": {
        const [lang, ...meta] = String(node.attrs?.language ?? "").split(" ");
        return [{ type: "code", lang: lang || null, meta: meta.join(" ") || null, value: plainText(node) }];
      }
      case "horizontalRule":
        return [{ type: "thematicBreak" }];
      case "bulletList":
      case "orderedList":
      case "taskList":
        return [
          {
            type: "list",
            ordered: node.type === "orderedList",
            start: node.type === "orderedList" ? Number(node.attrs?.start ?? 1) : null,
            spread: false,
            children: (node.content ?? []).map((item) => ({
              type: "listItem" as const,
              spread: false,
              checked: item.type === "taskItem" ? Boolean(item.attrs?.checked) : null,
              children: blocksToMdast(item.content) as never[],
            })),
          },
        ];
      case "table":
        return [tableToMdast(node)];
      case "footnoteDefinition": {
        const label = String(node.attrs?.label ?? "");
        return [{ type: "footnoteDefinition", identifier: label.toLowerCase(), label, children: children() }];
      }
      case "rawBlock":
        return [{ type: "html", value: String(node.attrs?.value ?? "") }];
      default:
        return [];
    }
  });
}

export function toMarkdown(doc: DocNode): string {
  const root: Root = { type: "root", children: blocksToMdast(doc.content) };
  return serialize(root, {
    bullet: "-",
    emphasis: "*",
    rule: "-",
    listItemIndent: "one",
    extensions: [
      gfmTableToMarkdown({ tablePipeAlign: false }),
      gfmStrikethroughToMarkdown(),
      gfmTaskListItemToMarkdown(),
      gfmFootnoteToMarkdown(),
    ],
  });
}

// Markdown to visual

/** Something a writer should know before leaving the current view. */
export interface ConversionIssue {
  /** A blocked document cannot be shown in the other view at all. */
  kind: "unfinished" | "changes" | "removed" | "blocked";
  message: string;
}

interface Context {
  source: string;
  definitions: Map<string, Definition>;
  /** Definitions that some link or image uses. The rest have no visual form. */
  used: Set<string>;
  issues: ConversionIssue[];
}

const withMark = (nodes: DocNode[], mark: Mark): DocNode[] =>
  nodes.map((node) => ({ ...node, marks: [...(node.marks ?? []), mark] }));

function inlineToDoc(nodes: Nodes[], context: Context, inCell = false): DocNode[] {
  return nodes.flatMap((node): DocNode[] => {
    const children = () => inlineToDoc((node as { children: Nodes[] }).children, context, inCell);
    const link = (url: string, title?: string | null) =>
      withMark(children(), { type: "link", attrs: { href: url, title: title ?? null } });
    const image = (src: string, alt?: string | null, title?: string | null): DocNode[] => [
      { type: "image", attrs: { src, alt: alt ?? "", title: title ?? null } },
    ];
    switch (node.type) {
      case "text":
        return node.value ? [{ type: "text", text: node.value.replace(/\n/g, " ") }] : [];
      case "inlineCode":
        return [{ type: "text", text: node.value, marks: [{ type: "code" }] }];
      case "strong":
        return withMark(children(), { type: "bold" });
      case "emphasis":
        return withMark(children(), { type: "italic" });
      case "delete":
        return withMark(children(), { type: "strike" });
      case "link":
        return link(node.url, node.title);
      case "linkReference": {
        const target = context.definitions.get(node.identifier);
        context.used.add(node.identifier);
        return target ? link(target.url, target.title) : children();
      }
      case "image":
        return image(node.url, node.alt, node.title);
      case "imageReference": {
        const target = context.definitions.get(node.identifier);
        context.used.add(node.identifier);
        return target ? image(target.url, node.alt, target.title) : [];
      }
      case "break":
        return [{ type: "hardBreak" }];
      case "footnoteReference":
        return [{ type: "footnoteReference", attrs: { label: node.label ?? node.identifier } }];
      case "html":
        return inCell && /^<br\s*\/?>$/i.test(node.value)
          ? [{ type: "hardBreak" }]
          : [{ type: "rawInline", attrs: { value: node.value } }];
      default:
        return [];
    }
  });
}

function blocksToDoc(nodes: Nodes[], context: Context): DocNode[] {
  return nodes.flatMap((node): DocNode[] => {
    const blocks = (children: Nodes[]) => {
      const content = blocksToDoc(children, context);
      return content.length ? content : [{ type: "paragraph" }];
    };
    switch (node.type) {
      case "paragraph":
        return [{ type: "paragraph", content: inlineToDoc(node.children, context) }];
      case "heading":
        return [
          { type: "heading", attrs: { level: node.depth }, content: inlineToDoc(node.children, context) },
        ];
      case "blockquote":
        return [{ type: "blockquote", content: blocks(node.children) }];
      case "code": {
        const raw = context.source.slice(node.position?.start.offset, node.position?.end.offset);
        const fence = /^(`{3,}|~{3,})/.exec(raw)?.[1];
        if (fence && !new RegExp(`\\n[ >]*${fence[0]}{${fence.length},}\\s*$`).test(raw)) {
          context.issues.push({ kind: "unfinished", message: "A code block is missing its closing fence." });
        }
        const language = [node.lang, node.meta].filter(Boolean).join(" ") || null;
        return [
          {
            type: "codeBlock",
            attrs: { language },
            content: node.value ? [{ type: "text", text: node.value }] : [],
          },
        ];
      }
      case "thematicBreak":
        return [{ type: "horizontalRule" }];
      case "list": {
        const tasks = node.children.filter((item) => typeof item.checked === "boolean").length;
        if (tasks && (tasks < node.children.length || node.ordered)) {
          context.issues.push({
            kind: "removed",
            message: "A list mixed tasks with other items. Every item became a task.",
          });
        }
        return [
          {
            type: tasks ? "taskList" : node.ordered ? "orderedList" : "bulletList",
            ...(node.ordered && !tasks ? { attrs: { start: node.start ?? 1 } } : {}),
            content: node.children.map((item) => {
              const content = blocks(item.children);
              // List items begin with a paragraph in the visual editor.
              if (content[0]!.type !== "paragraph") content.unshift({ type: "paragraph" });
              return tasks
                ? { type: "taskItem", attrs: { checked: item.checked === true }, content }
                : { type: "listItem", content };
            }),
          },
        ];
      }
      case "table":
        if (node.children.some((row) => row.children.length > node.children[0]!.children.length)) {
          context.issues.push({
            kind: "removed",
            message: "A table row had more cells than its heading row. The extra cells were left out.",
          });
        }
        return [
          {
            type: "table",
            content: node.children.map((row, index) => ({
              type: "tableRow",
              content: Array.from({ length: node.children[0]!.children.length }, (_, column) => ({
                type: index ? "tableCell" : "tableHeader",
                attrs: { align: node.align?.[column] ?? null },
                content: [
                  {
                    type: "paragraph",
                    content: inlineToDoc(row.children[column]?.children ?? [], context, true),
                  },
                ],
              })),
            })),
          },
        ];
      case "footnoteDefinition":
        return [
          {
            type: "footnoteDefinition",
            attrs: { label: node.label ?? node.identifier },
            content: blocks(node.children),
          },
        ];
      case "html":
        return [{ type: "rawBlock", attrs: { value: node.value } }];
      default:
        return [];
    }
  });
}

/** Attributes that only affect editing, so they never count as a difference. */
const PRESENTATION = new Set(["colwidth", "type", "target", "rel", "class"]);

/** Drop empty attributes and join neighboring text, so two documents can be compared by what they say. */
function canonical(node: DocNode): DocNode {
  const result: DocNode = { type: node.type };
  const attrs = Object.entries(node.attrs ?? {})
    .filter(([key, value]) => value !== null && value !== "" && !PRESENTATION.has(key))
    .filter(([key, value]) => !(["colspan", "rowspan", "start"].includes(key) && value === 1))
    .sort(([a], [b]) => (a < b ? -1 : 1));
  if (attrs.length) result.attrs = Object.fromEntries(attrs);
  if (node.marks?.length) {
    result.marks = node.marks
      .map((mark) => canonical(mark as DocNode) as Mark)
      .sort((a, b) => (a.type < b.type ? -1 : 1));
  }
  if (node.text !== undefined) result.text = node.text;
  const inCell = node.type === "tableCell" || node.type === "tableHeader";
  const content: DocNode[] = [];
  for (const child of (node.content ?? []).map(canonical)) {
    const last = content.at(-1);
    if (child.type === "paragraph" && !child.content?.length && !inCell) continue;
    if (
      last?.type === "text" &&
      child.type === "text" &&
      JSON.stringify(last.marks) === JSON.stringify(child.marks)
    ) {
      last.text = `${last.text}${child.text}`;
    } else content.push(child);
  }
  if (content.at(-1)?.type === "hardBreak") content.pop();
  if (content.length) result.content = content;
  return result;
}

export const sameContent = (a: DocNode, b: DocNode) =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

export const parse = (source: string): Root =>
  fromMarkdown(source, {
    extensions: [gfmTable(), gfmStrikethrough({ singleTilde: false }), gfmTaskListItem(), gfmFootnote()],
    mdastExtensions: [
      gfmTableFromMarkdown(),
      gfmStrikethroughFromMarkdown(),
      gfmTaskListItemFromMarkdown(),
      gfmFootnoteFromMarkdown(),
    ],
  });

/**
 * Where a quotation can go near the cursor. It may split a paragraph. It goes after a code block, list, table or other
 * block it would break, and before the references.
 */
export function quotationPoint(source: string, cursor: number): number {
  const blocks = parse(source).children.map((node) => ({
    type: node.type,
    start: node.position!.start.offset!,
    end: node.position!.end.offset!,
  }));
  const inside = blocks.find(({ start, end }) => start < cursor && cursor < end);
  const after = !inside || inside.type === "paragraph" ? cursor : inside.end;
  const references = blocks.find(({ type }) => type === "footnoteDefinition")?.start ?? source.length;
  return Math.min(after, references);
}

export function fromSource(source: string): { doc: DocNode; issues: ConversionIssue[] } {
  const tree = parse(source);
  const context: Context = { source, definitions: new Map(), used: new Set(), issues: [] };
  const collect = (node: Nodes) => {
    if (node.type === "definition") {
      if (!context.definitions.has(node.identifier)) context.definitions.set(node.identifier, node);
      else {
        context.issues.push({
          kind: "removed",
          message: `The address [${node.label ?? node.identifier}] was written twice. Only the first was kept.`,
        });
      }
    } else if ("children" in node) node.children.forEach(collect);
  };
  collect(tree);
  const content = blocksToDoc(tree.children, context);
  for (const [identifier, { label }] of context.definitions) {
    if (context.used.has(identifier)) continue;
    context.issues.push({
      kind: "removed",
      message: `Nothing links to the address [${label ?? identifier}], so it was left out.`,
    });
  }
  const doc: DocNode = { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
  const labels = new Map<string, number>();
  walk(doc, (node) => {
    if (node.type === "footnoteDefinition") {
      const label = String(node.attrs?.label).toLowerCase();
      labels.set(label, (labels.get(label) ?? 0) + 1);
    }
    if (node.type !== "text" || node.marks?.some((mark) => mark.type === "code")) return;
    for (const match of node.text!.matchAll(/(?<!\\)\[\^([^[\]\s]+)\]/g)) {
      context.issues.push({ kind: "unfinished", message: `Footnote ${match[1]} has no text yet.` });
    }
  });
  for (const [label, count] of labels) {
    if (count > 1)
      context.issues.push({ kind: "unfinished", message: `Footnote ${label} is defined twice.` });
  }
  return { doc, issues: context.issues };
}

// Switching and reading

export interface Switched {
  document: EssayDocument;
  /** What the change leaves out or rewrites. Only a blocked one stops it. */
  issues: ConversionIssue[];
}

const TOO_DEEP: ConversionIssue = {
  kind: "blocked",
  message: "This text has too many levels to show here. You can still edit it in Markdown.",
};

/** Text nested beyond what can be read keeps its words, so saving and counting still work. */
function readSource(source: string): { doc: DocNode; issues: ConversionIssue[] } {
  try {
    return fromSource(source);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    const content = [{ type: "paragraph", content: [{ type: "text", text: source }] }];
    return { doc: { type: "doc", content }, issues: [TOO_DEEP] };
  }
}

export function switchMode(document: EssayDocument): Switched {
  if (document.mode === "visual") {
    const content = toMarkdown(document.content);
    const exact = sameContent(fromSource(content).doc, document.content);
    return {
      document: { v: 1, mode: "source", content },
      issues: exact
        ? []
        : [{ kind: "removed", message: "Some formatting couldn’t be converted to Markdown." }],
    };
  }
  const { doc, issues } = readSource(document.content);
  const visual: EssayDocument = { v: 1, mode: "visual", content: doc };
  if (issues.includes(TOO_DEEP) || !isEssayDocument(visual)) return { document, issues: [TOO_DEEP] };
  if (!issues.length && !sameContent(fromSource(toMarkdown(doc)).doc, doc)) {
    issues.push({
      kind: "changes",
      message: "Some Markdown may be written a little differently, with the same result.",
    });
  }
  return { document: visual, issues };
}

export const asDoc = (document: EssayDocument): DocNode =>
  document.mode === "visual" ? document.content : readSource(document.content).doc;

/** What a download in another format leaves out or changes, in words for the writer. */
export const lossesOf = (document: EssayDocument): string[] =>
  document.mode === "visual"
    ? []
    : readSource(document.content)
        .issues.filter(({ kind }) => kind === "changes" || kind === "removed")
        .map(({ message }) => message);

/** Readable Markdown for a download. Source mode gives back exactly what the writer typed. */
export function exportMarkdown(title: string, document: EssayDocument): string {
  const body = document.mode === "source" ? document.content : toMarkdown(document.content);
  const text = title.trim();
  const heading = text
    ? toMarkdown({
        type: "doc",
        content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text }] }],
      })
    : "";
  return [heading, body].filter(Boolean).join("\n").replace(/\n*$/, "\n");
}
