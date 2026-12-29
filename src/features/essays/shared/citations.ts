import { type DocNode, plainText, walk } from "./document";
import type { EssayBook } from "./essays";

/** The private record behind a linked quotation. Only its label ever appears in the essay text. */
export interface Citation {
  id: string;
  label: string;
  noteId: string;
  bookId: string | null;
  /** The work it comes from, so the editor can name it again when undo brings a quotation back. */
  book: Omit<EssayBook, "chosen" | "cited"> | null;
  /** The exact words that were verified when the link was made. */
  text: string;
  source: string;
  /** Whether the saved Quote still says this. "gone" means it is in Trash or deleted. */
  saved: "same" | "changed" | "gone";
}

export interface CitationState {
  state: "verified" | "changed";
  label: string;
  citation: Citation;
}

/** Line wrapping can differ between editors. Every other character must match. */
const normal = (text: string) => text.replace(/\s+/g, " ").trim();

const QUOTED = /[“"„«]([^“”"„«»]*)[”"“»]\s*$/;

/** The words a reference stands behind: its block quotation, or the quoted words just before it. */
export function citedText(reference: DocNode, parents: DocNode[]): string {
  const quote = parents.findLast((node) => node.type === "blockquote");
  if (quote) return normal(plainText(quote));
  const siblings = parents.at(-1)?.content ?? [];
  const before = siblings.slice(0, siblings.indexOf(reference)).map((node) => plainText(node));
  return normal(QUOTED.exec(before.join(""))?.[1] ?? "");
}

/**
 * Check every reference against the words it was linked to. A copied label never makes other words verified,
 * and an edited quotation is flagged instead of being credited to the source.
 */
export function checkCitations(doc: DocNode, citations: Citation[]): CitationState[] {
  const byLabel = new Map(citations.map((citation) => [citation.label.toLowerCase(), citation]));
  const result: CitationState[] = [];
  walk(doc, (node, parents) => {
    if (node.type !== "footnoteReference") return;
    const label = String(node.attrs?.label);
    const citation = byLabel.get(label.toLowerCase());
    if (!citation) return;
    const matches = citedText(node, parents) === normal(citation.text);
    result.push({ state: matches ? "verified" : "changed", label, citation });
  });
  return result;
}

/** The names the text refers to, in lower case. */
export function usedLabels(doc: DocNode): Set<string> {
  const labels = new Set<string>();
  walk(doc, (node) => {
    if (node.type === "footnoteReference") labels.add(String(node.attrs?.label).toLowerCase());
  });
  return labels;
}

export interface LooseReference {
  label: string;
  noteId: string;
  start: number;
  end: number;
  /** The words in the Quote, so a later change to it is noticed. */
  text: string;
}

/**
 * References whose words come from a saved Quote but are not linked to it, such as after a rename. The words must
 * appear in the Quote exactly, so a name alone never earns a source.
 */
export function findLooseReferences(
  doc: DocNode,
  citations: Citation[],
  quotes: { id: string; text: string }[],
): LooseReference[] {
  const linked = new Set(
    checkCitations(doc, citations)
      .filter((item) => item.state === "verified")
      .map((item) => item.label.toLowerCase()),
  );
  const found = new Map<string, LooseReference>();
  walk(doc, (node, parents) => {
    if (node.type !== "footnoteReference") return;
    const label = String(node.attrs?.label);
    const words = citedText(node, parents);
    if (!words || linked.has(label.toLowerCase()) || found.has(label.toLowerCase())) return;
    for (const { id: noteId, text } of quotes) {
      const whole = normal(text) === words;
      const start = whole ? 0 : text.indexOf(words);
      if (start < 0) continue;
      const end = whole ? text.length : start + words.length;
      found.set(label.toLowerCase(), { label, noteId, start, end, text: text.slice(start, end) });
      return;
    }
  });
  return [...found.values()];
}

/** A short readable label that the essay does not use yet. */
export function freeLabel(title: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((label) => label.toLowerCase()));
  const skip = new Set(["a", "an", "the", "of", "and"]);
  const words = title
    .normalize("NFKD")
    .toLowerCase()
    .match(/[a-z0-9]+/g)
    ?.filter((word) => !skip.has(word));
  const base = words?.[0]?.slice(0, 20) ?? "source";
  if (!used.has(base)) return base;
  for (let number = 2; ; number++) if (!used.has(`${base}-${number}`)) return `${base}-${number}`;
}

/** The blocks inserted for a quotation. The reference entry names the source without any private identifier. */
export function citationBlocks(
  text: string,
  label: string,
  source: string,
): { quote: DocNode; entry: DocNode } {
  const paragraphs = text.split(/\n{2,}/).map((paragraph): DocNode => ({
    type: "paragraph",
    content: paragraph
      .split("\n")
      .flatMap((line, index): DocNode[] => [
        ...(index ? [{ type: "hardBreak" }] : []),
        ...(line ? [{ type: "text", text: line }] : []),
      ]),
  }));
  paragraphs.at(-1)!.content!.push({ type: "footnoteReference", attrs: { label } });
  return {
    quote: { type: "blockquote", content: paragraphs },
    entry: {
      type: "footnoteDefinition",
      attrs: { label },
      content: [{ type: "paragraph", content: [{ type: "text", text: source }] }],
    },
  };
}
