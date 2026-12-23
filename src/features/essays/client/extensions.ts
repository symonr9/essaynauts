import { type Extensions, Node } from "@tiptap/core";
import { Image } from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import StarterKit from "@tiptap/starter-kit";
import { ALIGNMENTS, LOCAL_IMAGE, MAX_SPAN } from "../shared/document";
import { loadImage } from "./files";

/** Links a writer can keep. Script and data addresses never become clickable. */
const SAFE_LINK = /^(https?:|mailto:|#)/i;

const label = { label: { default: "", rendered: false } };

const FootnoteReference = Node.create({
  name: "footnoteReference",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes: () => label,
  parseHTML: () => [
    { tag: "sup[data-footnote]", getAttrs: (element) => ({ label: element.getAttribute("data-footnote") }) },
  ],
  renderHTML: ({ node }) => [
    "sup",
    { "data-footnote": node.attrs.label, "aria-label": `Footnote ${node.attrs.label}` },
    `[${node.attrs.label}]`,
  ],
});

const FootnoteDefinition = Node.create({
  name: "footnoteDefinition",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes: () => label,
  parseHTML: () => [
    {
      tag: "aside[data-footnote]",
      getAttrs: (element) => ({ label: element.getAttribute("data-footnote") }),
    },
  ],
  renderHTML: ({ node }) => [
    "aside",
    { "data-footnote": node.attrs.label, "aria-label": `Text of footnote ${node.attrs.label}` },
    0,
  ],
});

/** Markup this editor does not support. It is shown as characters, never run, and exported unchanged. */
const raw = (name: string, inline: boolean) =>
  Node.create({
    name,
    group: inline ? "inline" : "block",
    inline,
    atom: true,
    addAttributes: () => ({ value: { default: "", rendered: false } }),
    parseHTML: () => [
      {
        tag: inline ? "code[data-raw]" : "pre[data-raw]",
        priority: 100,
        getAttrs: (element) => ({ value: element.textContent }),
      },
    ],
    renderHTML: ({ node }) => [
      inline ? "code" : "pre",
      { "data-raw": "", title: "Kept as written. This editor does not format it." },
      node.attrs.value as string,
    ],
  });

const align = {
  align: {
    default: null,
    parseHTML: (element: HTMLElement) => {
      const value = (element.style.textAlign || element.getAttribute("align") || "").toLowerCase();
      return ALIGNMENTS.includes(value) ? value : null;
    },
    renderHTML: ({ align: value }: Record<string, unknown>) =>
      value ? { style: `text-align: ${String(value)}` } : {},
  },
};

/** Attached images load from this device. A remote address stays a placeholder and is never requested. */
const EssayImage = Image.extend({
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement("span");
      dom.className = "essay-image";
      const src = String(node.attrs.src ?? "");
      const alt = String(node.attrs.alt ?? "");
      const explain = (text: string) => {
        dom.dataset.missing = "";
        dom.textContent = alt ? `${text} Description: ${alt}` : text;
      };
      let url: string | undefined;
      let gone = false;
      const local = LOCAL_IMAGE.exec(src);
      if (local) {
        loadImage(local[1]!).then(
          (blob) => {
            if (gone) return;
            url = URL.createObjectURL(blob);
            const picture = document.createElement("img");
            picture.src = url;
            picture.alt = alt;
            dom.replaceChildren(picture);
          },
          () => explain("This image is missing from this device."),
        );
      } else explain(`Image not loaded (${src.slice(0, 80)}). Attach a copy to see it.`);
      return {
        dom,
        destroy: () => {
          gone = true;
          if (url) URL.revokeObjectURL(url);
        },
      };
    };
  },
});

export const essayExtensions = (): Extensions => [
  StarterKit.configure({
    underline: false,
    link: {
      openOnClick: false,
      autolink: false,
      isAllowedUri: (url) => SAFE_LINK.test(url),
      HTMLAttributes: { rel: "noopener noreferrer nofollow" },
    },
  }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Table.configure({ resizable: false }),
  TableRow,
  TableHeader.extend({
    content: "paragraph+",
    addAttributes() {
      return { ...this.parent?.(), ...align };
    },
  }),
  TableCell.extend({
    content: "paragraph+",
    addAttributes() {
      return { ...this.parent?.(), ...align };
    },
  }),
  EssayImage.configure({ inline: true }),
  FootnoteReference,
  FootnoteDefinition,
  raw("rawBlock", false),
  raw("rawInline", true),
  Placeholder.configure({ placeholder: "Begin anywhere." }),
];

const TRACKING = /^(utm_\w+|fbclid|gclid|mc_eid|igshid)$/i;

/** Remove trackers from pasted pages. The editor's schema already drops scripts, styles and unknown elements. */
export function cleanPaste(html: string): string {
  const page = new DOMParser().parseFromString(html, "text/html");
  for (const element of page.querySelectorAll("script, style, iframe, object, meta, link, title"))
    element.remove();
  // The editor marks what it copied itself. An attached image may move within or between essays.
  const isOwn = page.querySelector("[data-pm-slice]") !== null;
  for (const picture of page.querySelectorAll("img")) {
    if (isOwn && LOCAL_IMAGE.test(picture.getAttribute("src") ?? "")) continue;
    const tiny = [picture.getAttribute("width"), picture.getAttribute("height")].some((size) =>
      /^[01]$/.test(size ?? ""),
    );
    if (tiny || !/^https?:/i.test(picture.getAttribute("src") ?? "")) picture.remove();
  }
  for (const cell of page.querySelectorAll("td, th")) {
    for (const name of ["colspan", "rowspan"]) {
      const span = Number(cell.getAttribute(name) ?? 1);
      if (!Number.isInteger(span) || span < 1 || span > MAX_SPAN) cell.removeAttribute(name);
    }
  }
  for (const link of page.querySelectorAll("a[href]")) {
    try {
      const url = new URL(link.getAttribute("href")!);
      const names = [...url.searchParams.keys()].filter((name) => TRACKING.test(name));
      if (!names.length) continue;
      for (const name of names) url.searchParams.delete(name);
      link.setAttribute("href", url.href);
    } catch {
      // A relative link has no meaning outside its page, and the schema decides what to keep.
    }
  }
  return page.body.innerHTML;
}
