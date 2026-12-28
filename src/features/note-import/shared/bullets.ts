/** A line of a list: "- ", another bullet or a number, and then words. */
const BULLET = /^(\s*)(?:[-*•◦▪●○■‣–]|(\d{1,3}[.)]))\s+(?=\S)/;
const TAB = "    ";

/** How far a line of a list is indented and what it says, or null when it is in no list. A number stays with
 * the words, because “5. May” can also be a date. */
export function bulletOf(text: string): { indent: number; words: string } | null {
  const found = BULLET.exec(text);
  if (!found) return null;
  return {
    indent: found[1]!.replaceAll("\t", TAB).length,
    words: text.slice(found[2] ? found[1]!.length : found[0].length),
  };
}
