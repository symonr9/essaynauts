import "server-only";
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

/** Number footnotes in the order the text refers to them. Entries nothing refers to come last, so none is lost. */
export function footnotes(doc: DocNode) {
  const entries = new Map<string, DocNode[]>();
  const order: string[] = [];
  const nameOf = (node: DocNode) => String(node.attrs?.label ?? "").toLowerCase();
  walk(doc, (node) => {
    if (node.type === "footnoteDefinition" && !entries.has(nameOf(node))) {
      entries.set(nameOf(node), node.content ?? []);
    }
    if (node.type === "footnoteReference" && !order.includes(nameOf(node))) order.push(nameOf(node));
  });
  const used = order.filter((label) => entries.has(label));
  const labels = [...used, ...[...entries.keys()].filter((label) => !used.includes(label))];
  return {
    /** The note's number, or 0 when the text refers to an entry that is not there. */
    numberOf: (label: string) => labels.indexOf(label.toLowerCase()) + 1,
    list: labels.map((label, index) => ({
      number: index + 1,
      content: entries.get(label)!,
      isUsed: index < used.length,
    })),
  };
}
