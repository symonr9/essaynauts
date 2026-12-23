import "server-only";
import { AppError } from "@/server/errors";
import { type DocNode, walk } from "../shared/document";

export interface Picture {
  bytes: Buffer;
  /** Such as "image/png". */
  type: string;
  width: number;
  height: number;
}

/** Addresses that may stay links in a file the reader opens somewhere else. */
export const SAFE_LINK = /^(https?:|mailto:)/i;

/** As much as one download may hold. */
export const MAX_EXPORT_BYTES = 200 * 1024 * 1024;

/** Count what goes into a file. The same picture or footnote can be used many times, and each use takes room. */
export function budget(limit: number) {
  let used = 0;
  return (size: number) => {
    used += size;
    if (used > limit) throw new AppError("too_large", 413, "This essay is too large for one file.");
  };
}

/**
 * Number footnotes in the order the text refers to them. Entries nothing refers to come last, and so does a second
 * entry with the same label, so none is lost.
 */
export function footnotes(doc: DocNode) {
  const entries = new Map<string, DocNode[]>();
  const spare: { label: string; content: DocNode[] }[] = [];
  const order = new Set<string>();
  const nameOf = (node: DocNode) => String(node.attrs?.label ?? "").toLowerCase();
  walk(doc, (node) => {
    if (node.type === "footnoteDefinition") {
      const content = node.content ?? [];
      if (entries.has(nameOf(node))) spare.push({ label: nameOf(node), content });
      else entries.set(nameOf(node), content);
    }
    if (node.type === "footnoteReference") order.add(nameOf(node));
  });
  const labels = [...new Set([...[...order].filter((label) => entries.has(label)), ...entries.keys()])];
  const numbers = new Map(labels.map((label, index) => [label, index + 1]));
  const all = [...labels.map((label) => ({ label, content: entries.get(label)! })), ...spare];
  return {
    /** The note's number, or 0 when the text refers to an entry that is not there. */
    numberOf: (label: string) => numbers.get(label.toLowerCase()) ?? 0,
    list: all.map((entry, index) => ({ ...entry, number: index + 1 })),
  };
}
