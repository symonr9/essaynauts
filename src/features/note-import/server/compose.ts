import type { Draft } from "../shared/review";

const join = (...parts: (string | null)[]) => parts.filter((part) => part?.trim()).join("\n\n");

/**
 * The words of a Note as it will be saved. Only a Quote and a Link keep a comment apart, and only a Link keeps an
 * address, so other kinds carry them at the end instead of losing them.
 */
export function composeWords({ kind, text, commentary, url }: Draft): { text: string; commentary: string } {
  if (kind === "link") return { text, commentary };
  if (kind === "quote") return { text, commentary: join(commentary, url) };
  return { text: join(text, commentary, url), commentary: "" };
}
