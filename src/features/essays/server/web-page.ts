import "server-only";
import { type DocNode, LOCAL_IMAGE, plainText } from "../shared/document";
import { budget, footnotes, MAX_EXPORT_BYTES, type Picture, SAFE_LINK } from "./export-parts";

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Set for paper as well as the screen, because printing this page is how a reader makes a PDF. */
const STYLE = `
  body { max-width: 42rem; margin: 3rem auto; padding: 0 1.25rem; font: 1.125rem/1.6 Georgia, serif; color: #1a1a1a; background: #fff; overflow-wrap: anywhere; }
  h1, h2, h3, h4, h5, h6 { line-height: 1.25; margin: 2em 0 0.6em; break-after: avoid; }
  h1:first-child { margin-top: 0; }
  blockquote { margin: 1.2em 0; padding-inline-start: 1.2em; border-inline-start: 3px solid #999; }
  pre { padding: 0.8em; border: 1px solid #ccc; white-space: pre-wrap; }
  pre, code { font-family: Consolas, Menlo, monospace; font-size: 0.9em; }
  img { max-width: 100%; height: auto; }
  table { border-collapse: collapse; margin: 1.2em 0; }
  th, td { border: 1px solid #999; padding: 0.4em 0.6em; vertical-align: top; }
  li > p { margin: 0.2em 0; }
  .tasks { list-style: none; padding-inline-start: 0; }
  .tasks > li { display: flex; gap: 0.5em; }
  .tasks p:first-child { margin-top: 0; }
  th > p, td > p { margin: 0; }
  .notes li > p { display: inline; }
  .notes { margin-top: 3em; border-top: 1px solid #999; font-size: 0.9em; }
  a { color: #1a4f8b; }
  img, table, blockquote, pre { break-inside: avoid; }
  @page { margin: 2.2cm; }
  @media print { body { max-width: none; margin: 0; padding: 0; font-size: 11.5pt; } a { color: inherit; } .back { display: none; } }
`;

/** One HTML file with its pictures inside. It has no script and loads nothing from anywhere. */
export function webPage(
  title: string,
  doc: DocNode,
  pictures: ReadonlyMap<string, Picture>,
  limit = MAX_EXPORT_BYTES,
): string {
  const notes = footnotes(doc);
  const spend = budget(limit);
  const seen = new Set<number>();

  const inline = (node: DocNode): string => {
    if (node.type === "hardBreak") return "<br>";
    if (node.type === "rawInline") return `<code>${escape(String(node.attrs?.value ?? ""))}</code>`;
    if (node.type === "image") {
      const alt = escape(String(node.attrs?.alt ?? ""));
      const picture = pictures.get(LOCAL_IMAGE.exec(String(node.attrs?.src ?? ""))?.[1] ?? "");
      // Base64 takes a third more room.
      if (picture) spend((picture.bytes.length * 4) / 3);
      return picture
        ? `<img alt="${alt}" src="data:${picture.type};base64,${picture.bytes.toString("base64")}">`
        : `<em>[Image not included${alt && `: ${alt}`}]</em>`;
    }
    if (node.type === "footnoteReference") {
      const label = String(node.attrs?.label ?? "");
      const number = notes.numberOf(label);
      if (!number) return `<sup>[${escape(label)}]</sup>`;
      // Only the first reference is where the way back leads.
      const id = seen.has(number) ? "" : ` id="ref-${number}"`;
      seen.add(number);
      return `<sup><a${id} href="#note-${number}">${number}</a></sup>`;
    }
    let html = escape(node.text ?? "");
    for (const { type, attrs } of node.marks ?? []) {
      if (type === "code") html = `<code>${html}</code>`;
      if (type === "bold") html = `<strong>${html}</strong>`;
      if (type === "italic") html = `<em>${html}</em>`;
      if (type === "strike") html = `<s>${html}</s>`;
      if (type === "link" && SAFE_LINK.test(String(attrs?.href ?? ""))) {
        html = `<a href="${escape(String(attrs!.href))}" rel="noreferrer">${html}</a>`;
      }
    }
    return html;
  };
  const inlines = (node: DocNode) => (node.content ?? []).map(inline).join("");
  const blocks = (nodes: DocNode[] = []) => nodes.map(block).join("\n");

  const cell = (node: DocNode): string => {
    const tag = node.type === "tableHeader" ? "th" : "td";
    const { align, colspan, rowspan } = node.attrs ?? {};
    const more = [
      Number(colspan) > 1 && ` colspan="${Number(colspan)}"`,
      Number(rowspan) > 1 && ` rowspan="${Number(rowspan)}"`,
      align && ` style="text-align: ${escape(String(align))}"`,
    ];
    return `<${tag}${more.filter(Boolean).join("")}>${blocks(node.content)}</${tag}>`;
  };

  function block(node: DocNode): string {
    switch (node.type) {
      case "paragraph":
        return node.content?.length ? `<p dir="auto">${inlines(node)}</p>` : "";
      case "heading": {
        // The title is the only first-level heading.
        const level = Math.min(6, (Number(node.attrs?.level) || 1) + (title ? 1 : 0));
        return `<h${level} dir="auto">${inlines(node)}</h${level}>`;
      }
      case "blockquote":
        return `<blockquote dir="auto">${blocks(node.content)}</blockquote>`;
      case "codeBlock":
        return `<pre><code>${escape(plainText(node))}</code></pre>`;
      case "rawBlock":
        return `<pre>${escape(String(node.attrs?.value ?? ""))}</pre>`;
      case "horizontalRule":
        return "<hr>";
      case "bulletList":
        return `<ul>${blocks(node.content)}</ul>`;
      case "orderedList":
        return `<ol start="${Number(node.attrs?.start ?? 1)}">${blocks(node.content)}</ol>`;
      case "taskList":
        return `<ul class="tasks">${blocks(node.content)}</ul>`;
      case "listItem":
        return `<li>${blocks(node.content)}</li>`;
      case "taskItem": {
        const [mark, word] = node.attrs?.checked ? ["☑", "Done"] : ["☐", "Not done"];
        return `<li><span role="img" aria-label="${word}">${mark}</span><div>${blocks(node.content)}</div></li>`;
      }
      case "table":
        return `<table>${(node.content ?? [])
          .map((row) => `<tr>${(row.content ?? []).map(cell).join("")}</tr>`)
          .join("\n")}</table>`;
      default:
        // Footnotes are gathered at the end.
        return "";
    }
  }

  const body = blocks(doc.content);
  const list = notes.list
    .map(({ number, content }) => {
      const back = seen.has(number)
        ? ` <a class="back" href="#ref-${number}" aria-label="Back to the text">↩</a>`
        : "";
      return `<li id="note-${number}">${blocks(content)}${back}</li>`;
    })
    .join("\n");
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title || "Untitled essay")}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
${title ? `<h1 dir="auto">${escape(title)}</h1>` : ""}
${body}
</main>
${list && `<section class="notes" aria-label="Notes"><ol>${list}</ol></section>`}
</body>
</html>
`;
}
