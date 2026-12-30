/**
 * A line of a list: "- ", another bullet or a number, and then words. A copy from a PDF has an invisible sign after the
 * bullet.
 */
const BULLET = /^(\s*)(?:([-*•◦▪●○■‣–])\u200b?|(\d{1,3}[.)])\u200b?)\s+(?=\S)/;
const TAB = "    ";
/** Google Docs and Word use these for smaller bullets. A copy from a PDF has no spaces before them. */
const SMALLER: Record<string, number> = { "○": 2, "◦": 2, "■": 4, "▪": 4 };

/** How far a line of a list is indented and what it says, or null when it is in no list. A number stays with
 * the words, because “5. May” can also be a date. */
export function bulletOf(text: string): { indent: number; words: string } | null {
  const found = BULLET.exec(text);
  if (!found) return null;
  const [all, space, sign, number] = found;
  return {
    indent: space!.replaceAll("\t", TAB).length || (SMALLER[sign ?? ""] ?? 0),
    words: text.slice(number ? space!.length : all.length),
  };
}
