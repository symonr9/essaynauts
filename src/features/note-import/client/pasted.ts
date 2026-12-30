import { bulletOf } from "../shared/bullets";
import { passageOf } from "../shared/marks";

/** A bold line up to this length, without the end of a sentence, stands for a heading. */
const LONGEST_HEADING = 90;
const BLOCKS = new Set(
  "ADDRESS ARTICLE ASIDE BLOCKQUOTE DD DIV DL DT FIGURE FOOTER HEADER MAIN P PRE SECTION TABLE TR".split(" "),
);
const SKIPPED = new Set("HEAD SCRIPT STYLE TEMPLATE TITLE".split(" "));
const lettersOf = (text: string) => (text.normalize("NFC").match(/\p{L}+/gu) ?? []).join("");

function isBold(text: Node, block: Element): boolean {
  for (let node = text.parentElement; node && node !== block.parentElement; node = node.parentElement) {
    // Google Docs puts everything in a <b> that says it is not bold.
    const weight = node.style.fontWeight;
    if (weight) return weight === "bold" || weight === "bolder" || Number(weight) >= 600;
    if (node.tagName === "B" || node.tagName === "STRONG") return true;
  }
  return false;
}

function isSlanted(text: Node, block: Element): boolean {
  for (let node = text.parentElement; node && node !== block.parentElement; node = node.parentElement) {
    const style = node.style.fontStyle;
    if (style) return /^(?:italic|oblique)/.test(style);
    if (node.tagName === "I" || node.tagName === "EM") return true;
  }
  return false;
}
/** They stand around slanted letters until a line is whole. No text holds them. */
const [OPEN, CLOSE] = ["\uE000", "\uE001"];
const ANY_SLANT = new RegExp(`[${OPEN}${CLOSE}]`, "g");
/** Put stars around a passage that is slanted as a whole. A few slanted words inside a sentence stay as they are. */
function starred(line: string): string {
  // One passage often comes in several pieces.
  const joined = line
    .replace(/\s+/g, " ")
    .replace(new RegExp(`${CLOSE}( ?)${OPEN}`, "g"), "$1")
    .replace(new RegExp(`${OPEN}( ?)`, "g"), `$1${OPEN}`)
    .replace(new RegExp(`( ?)${CLOSE}`, "g"), `${CLOSE}$1`);
  const bare = joined.replace(ANY_SLANT, "").replace(/\s+/g, " ").trim();
  if (bare.includes("*") || joined.split(OPEN).length !== 2) return bare;
  const marked = joined.replace(ANY_SLANT, "*").replace(/\s+/g, " ").trim();
  return passageOf(marked)?.isItalic ? marked : bare;
}

/** Whether line breaks in a text are shown, as in a block of code. */
function isKept(text: Node): boolean {
  for (let node = text.parentElement; node; node = node.parentElement) {
    if (node.style.whiteSpace) return node.style.whiteSpace.startsWith("pre");
    if (node.tagName === "PRE") return true;
  }
  return false;
}

/** The number that a page shows before an item of a numbered list. */
function numberOf(item: Element, list: Element): number {
  const items = [...list.children].filter((one) => one.tagName === "LI");
  const step = list.hasAttribute("reversed") ? -1 : 1;
  const given = (one: Element, name: string) => Number.parseInt(one.getAttribute(name) ?? "", 10);
  let number = given(list, "start");
  if (Number.isNaN(number)) number = step < 0 ? items.length : 1;
  for (const one of items) {
    const own = given(one, "value");
    if (!Number.isNaN(own)) number = own;
    if (one === item) break;
    number += step;
  }
  return number;
}

/** Whether a paragraph is one short bold line, which is how many people write a heading. */
function isHeading(block: Element): boolean {
  const words = block.textContent.trim();
  if (!/\p{L}/u.test(words) || words.length > LONGEST_HEADING || /[.,;!?]["”’]?$/.test(words)) return false;
  if (block.closest("li, blockquote") || block.querySelector("p, div, li, table")) return false;
  if ([...block.querySelectorAll("br")].some((line) => line.nextSibling)) return false;
  const texts = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    if (texts.currentNode.textContent!.trim() && !isBold(texts.currentNode, block)) return false;
  }
  return true;
}

/**
 * The text of a formatted copy, with "- " for its bullets, numbers for its numbered lists, "#" for its headings and ">"
 * for its quotations, and stars around a slanted passage. A plain copy loses these. Null when there is nothing to keep, or when any word would differ from
 * the plain copy.
 */
export function markedText(html: string, plain: string): string | null {
  // A parsed document runs no script and loads no picture.
  const page = new DOMParser().parseFromString(html, "text/html");
  // Google Docs writes its empty lines out. Elsewhere, the space around a paragraph stands for one.
  const isSpaced = !page.querySelector('[id^="docs-internal-guid"]');
  const levels = [...page.querySelectorAll("h1, h2, h3, h4, h5, h6")]
    .filter((heading) => heading.textContent.trim())
    .map((heading) => Number(heading.tagName[1]));
  const boldLevel = Math.min(6, Math.max(0, ...levels) + 1);
  /** Where everything is bold, bold says nothing. */
  let isMixed = false;
  let hasUpright = false;
  const texts = page.createTreeWalker(page.body, NodeFilter.SHOW_TEXT);
  while (!(isMixed && hasUpright) && texts.nextNode()) {
    const text = texts.currentNode;
    const isHeaded = text.parentElement!.closest("h1, h2, h3, h4, h5, h6, script, style");
    if (!text.textContent!.trim() || isHeaded) continue;
    isMixed ||= !isBold(text, page.body);
    hasUpright ||= !isSlanted(text, page.body);
  }
  const lines: string[] = [];
  let current = "";
  let hasStars = false;
  /** Spaces that stand at the start of a line on purpose. */
  let lead = "";
  /** What the next line starts with, and what the lines after it in the same block start with. */
  let [first, rest] = ["", ""];
  const end = () => {
    const words = first.startsWith("#")
      ? current.replace(ANY_SLANT, "").replace(/\s+/g, " ").trim()
      : starred(current);
    hasStars ||= words.includes("*") && !current.includes("*");
    const start = first + lead;
    current = lead = "";
    if (!words) return;
    lines.push(start + words);
    first = rest;
  };
  const space = () => {
    if (lines.length && lines.at(-1)!.trim()) lines.push("");
  };
  const inside = (node: Node, start: string, next: string) => {
    end();
    const before = [first, rest] as const;
    [first, rest] = [start, next];
    node.childNodes.forEach(walk);
    end();
    [first, rest] = before;
  };
  function walk(node: Node): void {
    if (node.nodeType === Node.TEXT_NODE) {
      const own = node.textContent!.replace(ANY_SLANT, "");
      // Where everything is slanted, that says nothing either.
      const isMarked = hasUpright && own.trim() !== "" && isSlanted(node, page.body);
      const text = isMarked && !/\n/.test(own.trim()) ? OPEN + own + CLOSE : own;
      if (!isKept(node)) current += isMarked ? OPEN + own + CLOSE : own;
      else {
        text.split(/\r?\n/).forEach((line, index) => {
          if (index && current.trim()) end();
          else if (index) lines.push("");
          if (!current.trim() && !first) lead = /^[ \t]*/.exec(line)![0];
          current += line;
        });
      }
      return;
    }
    if (!(node instanceof Element) || SKIPPED.has(node.tagName)) return;
    const name = node.tagName;
    if (name === "BR") {
      if (current.trim()) end();
      else lines.push("");
    } else if (name === "LI") {
      let depth = -1;
      for (let list = node.parentElement; list; list = list.parentElement) {
        if (list.tagName === "UL" || list.tagName === "OL") depth++;
      }
      const list = node.parentElement!;
      const quote = node.closest("blockquote") ? "> " : "";
      const mark = list.tagName === "OL" ? `${numberOf(node, list)}. ` : "- ";
      const indent = "  ".repeat(Math.max(0, depth));
      inside(node, quote + indent + mark, `${quote}${indent}  `);
    } else if (/^H[1-6]$/.test(name)) {
      inside(node, `${"#".repeat(Number(name[1]))} `, "");
    } else if (name === "BLOCKQUOTE" && !node.closest("li")) {
      end();
      if (isSpaced) space();
      inside(node, "> ", "> ");
      if (isSpaced) space();
    } else if (name === "UL" || name === "OL") {
      end();
      // The space before a list does not part it from the line that introduces it.
      const above = lines.at(-2) ?? "";
      if (lines.at(-1) === "" && above.endsWith(":") && !above.startsWith("#")) lines.pop();
      node.childNodes.forEach(walk);
      end();
    } else if (BLOCKS.has(name)) {
      const isApart = isSpaced && name === "P" && !node.closest("li, blockquote");
      end();
      if (isApart) space();
      if (isMixed && isHeading(node)) inside(node, `${"#".repeat(boldLevel)} `, "");
      else {
        node.childNodes.forEach(walk);
        end();
      }
      if (isApart) space();
    } else {
      node.childNodes.forEach(walk);
      if (name === "TD" || name === "TH") current += " ";
    }
  }
  page.body.childNodes.forEach(walk);
  end();
  const isMarked = hasStars || lines.some((line) => bulletOf(line) || /^(#{1,6}|>) /.test(line));
  const text = lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\n+|\s+$/g, "");
  return isMarked && lettersOf(text) === lettersOf(plain) ? text : null;
}
