/** One piece of visual content, in the JSON shape Tiptap uses. */
export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  text?: string;
}

/**
 * What an essay stores. Exactly one representation is active, so the two editors can never disagree.
 * Source mode keeps the writer's exact characters, including unfinished syntax.
 */
export type EssayDocument =
  { v: 1; mode: "visual"; content: DocNode } | { v: 1; mode: "source"; content: string };

const NODES = new Set([
  "doc",
  "paragraph",
  "heading",
  "text",
  "hardBreak",
  "blockquote",
  "codeBlock",
  "horizontalRule",
  "bulletList",
  "orderedList",
  "listItem",
  "taskList",
  "taskItem",
  "table",
  "tableRow",
  "tableHeader",
  "tableCell",
  "image",
  "footnoteReference",
  "footnoteDefinition",
  "rawBlock",
  "rawInline",
]);
const MARKS = new Set(["bold", "italic", "strike", "code", "link"]);
const MAX_DEPTH = 60;

export const emptyDocument = (): EssayDocument => ({
  v: 1,
  mode: "visual",
  content: { type: "doc", content: [{ type: "paragraph" }] },
});

export const ALIGNMENTS = ["left", "center", "right"];
/** More merged cells than any readable table needs, and few enough to copy safely. */
export const MAX_SPAN = 100;

/** Values that reach a style or a loop must be ones this application could have written. */
function hasSafeAttributes({ attrs }: DocNode): boolean {
  if (!attrs) return true;
  const { align, colspan, rowspan } = attrs;
  const isSpan = (value: unknown) =>
    value === undefined ||
    value === null ||
    (Number.isInteger(value) && Number(value) >= 1 && Number(value) <= MAX_SPAN);
  const isAligned = align === undefined || align === null || ALIGNMENTS.includes(align as string);
  return isAligned && isSpan(colspan) && isSpan(rowspan);
}

function isNode(value: unknown, depth = 0): value is DocNode {
  if (depth > MAX_DEPTH || typeof value !== "object" || value === null) return false;
  const node = value as DocNode;
  if (!NODES.has(node.type) || !hasSafeAttributes(node)) return false;
  if (node.type === "text" && typeof node.text !== "string") return false;
  if (node.marks && !(Array.isArray(node.marks) && node.marks.every((mark) => MARKS.has(mark?.type)))) {
    return false;
  }
  return (
    node.content === undefined ||
    (Array.isArray(node.content) && node.content.every((child) => isNode(child, depth + 1)))
  );
}

/** Accept only content this version understands. Anything else must stay untouched in storage. */
export function isEssayDocument(value: unknown): value is EssayDocument {
  if (typeof value !== "object" || value === null) return false;
  const document = value as EssayDocument;
  if (document.v !== 1) return false;
  if (document.mode === "source") return typeof document.content === "string";
  return document.mode === "visual" && isNode(document.content) && document.content.type === "doc";
}

const INLINE = new Set(["text", "hardBreak", "image", "footnoteReference", "rawInline"]);
export const isInline = (node: DocNode) => INLINE.has(node.type);

/** The words of a node as a reader sees them, without syntax. */
export function plainText(node: DocNode, separator = "\n"): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  const children = node.content ?? [];
  const blocks = children.length > 0 && !isInline(children[0]!);
  return children.map((child) => plainText(child, separator)).join(blocks ? separator : "");
}

const NOT_OWN = new Set(["blockquote", "footnoteDefinition", "heading", "codeBlock"]);

/** The paragraphs the writer wrote. Headings, code, quoted passages and sources are left out. */
export function ownWords(node: DocNode): string[] {
  if (NOT_OWN.has(node.type)) return [];
  const children = node.content ?? [];
  if (children.length && isInline(children[0]!)) return [plainText(node)];
  return children.flatMap(ownWords);
}

export function walk(
  node: DocNode,
  visit: (node: DocNode, parents: DocNode[]) => void,
  parents: DocNode[] = [],
): void {
  visit(node, parents);
  if (!node.content) return;
  const path = [...parents, node];
  for (const child of node.content) walk(child, visit, path);
}

let segmenter: Intl.Segmenter | undefined;
export const wordsIn = (text: string) => {
  segmenter ??= new Intl.Segmenter(undefined, { granularity: "word" });
  let count = 0;
  for (const part of segmenter.segment(text)) if (part.isWordLike) count++;
  return count;
};

/**
 * Count the words a reader sees in quotations, headings, tables, code and footnotes. Syntax, image descriptions
 * and reference entries that Essaynauts generated add nothing. The title is separate and never counted.
 */
export function countWords(node: DocNode, generatedLabels: ReadonlySet<string> = new Set()): number {
  if (
    node.type === "footnoteDefinition" &&
    generatedLabels.has(String(node.attrs?.label ?? "").toLowerCase())
  ) {
    return 0;
  }
  const children = node.content ?? [];
  // Join a block's text first, so formatting part of a word does not split it.
  if (children.some(isInline)) return wordsIn(plainText(node));
  return children.reduce((total, child) => total + countWords(child, generatedLabels), 0);
}

export const LOCAL_IMAGE = /^images\/([a-z0-9][a-z0-9-]*\.(?:png|jpg|webp))$/;

/** Names of attached images. Works on unfinished source too, so a save never forgets an attachment. */
export function imageNames(document: EssayDocument): string[] {
  const text = document.mode === "source" ? document.content : JSON.stringify(document.content);
  return [
    ...new Set([...text.matchAll(/images\/([a-z0-9][a-z0-9-]*\.(?:png|jpg|webp))/g)].map((m) => m[1]!)),
  ];
}
