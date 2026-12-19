"use client";

import { type Editor, useEditorState } from "@tiptap/react";
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Button, Dialog, Field } from "@/ui/controls";
import type { IconName } from "@/ui/icon";
import { walk } from "../shared/document";

const BLOCKS = [
  { value: "paragraph", label: "Paragraph" },
  ...[1, 2, 3, 4].map((level) => ({ value: `h${level}`, label: `Heading ${level}` })),
  { value: "codeBlock", label: "Code block" },
];

/** One tab stop. Arrow keys move between controls, and Home and End reach the edges. */
function Bar({ label, children }: { label: string; children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  const items = () => [...(bar.current?.querySelectorAll<HTMLElement>("button, select") ?? [])];
  useEffect(() => {
    const all = items();
    if (!all.some((item) => item.tabIndex === 0 && item.dataset.stop)) {
      all.forEach((item, index) => (item.tabIndex = index ? -1 : 0));
    }
  });
  const onKeyDown = (event: KeyboardEvent) => {
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: all.length - 1 }[event.key];
    if (next === undefined || at < 0) return;
    event.preventDefault();
    all[(next + all.length) % all.length]!.focus();
  };
  return (
    <div
      ref={bar}
      role="toolbar"
      aria-label={label}
      className="toolbar"
      onKeyDown={onKeyDown}
      onFocus={(event) => {
        for (const item of items()) {
          const here = item === event.target;
          item.tabIndex = here ? 0 : -1;
          if (here) item.dataset.stop = "";
          else delete item.dataset.stop;
        }
      }}
    >
      {children}
    </div>
  );
}

interface ToolbarProps {
  editor: Editor;
  onAttach: (file: File) => Promise<string | null>;
  children?: ReactNode;
}

type Panel = { kind: "link"; href: string } | { kind: "image"; src: string | null; alt: string } | null;

export function EditorToolbar({ editor, onAttach, children }: ToolbarProps) {
  const [panel, setPanel] = useState<Panel>(null);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const on = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      strike: current.isActive("strike"),
      code: current.isActive("code"),
      link: current.isActive("link"),
      blockquote: current.isActive("blockquote"),
      bulletList: current.isActive("bulletList"),
      orderedList: current.isActive("orderedList"),
      taskList: current.isActive("taskList"),
      table: current.isActive("table"),
      block: current.isActive("codeBlock")
        ? "codeBlock"
        : [1, 2, 3, 4].map((level) => current.isActive("heading", { level }) && `h${level}`).find(Boolean) ||
          "paragraph",
    }),
  });
  const run = () => editor.chain().focus();
  const toggle = (icon: IconName, name: string, key: keyof typeof on, action: () => void) => (
    <Button kind="quiet" icon={icon} iconOnly={name} aria-pressed={Boolean(on[key])} onClick={action} />
  );
  const setBlock = (value: string) => {
    if (value === "codeBlock") run().setCodeBlock().run();
    else if (value === "paragraph") run().setParagraph().run();
    else
      run()
        .setHeading({ level: Number(value[1]) as 1 })
        .run();
  };
  const addFootnote = () => {
    const used = new Set<string>();
    walk(editor.getJSON() as never, (node) => {
      if (node.type.startsWith("footnote")) used.add(String(node.attrs?.label));
    });
    let number = 1;
    while (used.has(String(number))) number++;
    const label = String(number);
    run()
      .insertContent({ type: "footnoteReference", attrs: { label } })
      .command(({ tr, state }) => {
        const definition = state.schema.nodes.footnoteDefinition!.create(
          { label },
          state.schema.nodes.paragraph!.create(),
        );
        tr.insert(tr.doc.content.size, definition);
        return true;
      })
      .focus("end")
      .run();
  };
  const submit = async () => {
    if (panel?.kind === "link") {
      const href = panel.href.trim();
      if (href && !/^(https?:\/\/|mailto:|#)/i.test(href)) {
        setError("Start the address with https://, http:// or mailto:.");
        return;
      }
      if (!href) run().extendMarkRange("link").unsetLink().run();
      else if (editor.state.selection.empty && !on.link) {
        run()
          .insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] })
          .run();
      } else run().extendMarkRange("link").setLink({ href }).run();
    }
    if (panel?.kind === "image") {
      const chosen = file.current?.files?.[0];
      let src = panel.src;
      if (chosen) {
        src = await onAttach(chosen);
        if (!src) {
          setError("That image could not be attached. Choose a PNG, JPEG or WebP under 10 MB.");
          return;
        }
      }
      if (!src) {
        setError("Choose an image file.");
        return;
      }
      run()
        .insertContent({ type: "image", attrs: { src, alt: panel.alt.trim() } })
        .run();
    }
    setPanel(null);
  };
  const openImage = () => {
    setError(null);
    const attrs = editor.isActive("image") ? editor.getAttributes("image") : null;
    setPanel({ kind: "image", src: (attrs?.src as string) ?? null, alt: (attrs?.alt as string) ?? "" });
  };
  return (
    <>
      <Bar label="Formatting">
        <select
          aria-label="Text style"
          value={String(on.block)}
          onChange={(event) => setBlock(event.target.value)}
        >
          {BLOCKS.map((block) => (
            <option key={block.value} value={block.value}>
              {block.label}
            </option>
          ))}
        </select>
        {toggle("bold", "Bold", "bold", () => run().toggleBold().run())}
        {toggle("italic", "Italic", "italic", () => run().toggleItalic().run())}
        {toggle("strike", "Strikethrough", "strike", () => run().toggleStrike().run())}
        {toggle("code", "Inline code", "code", () => run().toggleCode().run())}
        {toggle("quote", "Block quotation", "blockquote", () => run().toggleBlockquote().run())}
        {toggle("list", "Bulleted list", "bulletList", () => run().toggleBulletList().run())}
        {toggle("ordered", "Numbered list", "orderedList", () => run().toggleOrderedList().run())}
        {toggle("task", "Task list", "taskList", () => run().toggleTaskList().run())}
        {toggle("link", "Link", "link", () => {
          setError(null);
          setPanel({ kind: "link", href: (editor.getAttributes("link").href as string) ?? "" });
        })}
        {on.table ? (
          <>
            <Button kind="quiet" onClick={() => run().addRowAfter().run()}>
              Add row
            </Button>
            <Button kind="quiet" onClick={() => run().addColumnAfter().run()}>
              Add column
            </Button>
            <Button kind="quiet" onClick={() => run().deleteRow().run()}>
              Remove row
            </Button>
            <Button kind="quiet" onClick={() => run().deleteColumn().run()}>
              Remove column
            </Button>
            <Button kind="quiet" onClick={() => run().deleteTable().run()}>
              Remove table
            </Button>
          </>
        ) : (
          <Button
            kind="quiet"
            icon="table"
            iconOnly="Table"
            onClick={() => run().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run()}
          />
        )}
        <Button kind="quiet" icon="image" iconOnly="Image" onClick={openImage} />
        <Button kind="quiet" icon="footnote" iconOnly="Footnote" onClick={addFootnote} />
        {children}
      </Bar>
      <Dialog
        title={panel?.kind === "image" ? "Image" : "Link"}
        open={panel !== null}
        onClose={() => setPanel(null)}
      >
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {panel?.kind === "link" && (
            <Field label="Address" hint="Leave this empty to remove the link." error={error}>
              {(control) => (
                <input
                  {...control}
                  value={panel.href}
                  onChange={(event) => setPanel({ ...panel, href: event.target.value })}
                />
              )}
            </Field>
          )}
          {panel?.kind === "image" && (
            <>
              <Field
                label={panel.src ? "Replace with a file" : "Image file"}
                hint="PNG, JPEG or WebP. Essaynauts keeps a private copy without camera or location details."
                error={error}
              >
                {(control) => (
                  <input {...control} ref={file} type="file" accept="image/png,image/jpeg,image/webp" />
                )}
              </Field>
              <Field
                label="Description"
                hint="For readers who cannot see the image. Leave it empty if the image is decoration."
              >
                {(control) => (
                  <input
                    {...control}
                    value={panel.alt}
                    onChange={(event) => setPanel({ ...panel, alt: event.target.value })}
                  />
                )}
              </Field>
            </>
          )}
          <div className="row">
            <Button type="submit" kind="primary">
              Apply
            </Button>
            <Button onClick={() => setPanel(null)}>Cancel</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
