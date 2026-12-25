"use client";

import { type Editor, useEditorState } from "@tiptap/react";
import { flushSync } from "react-dom";
import { isTextSelection } from "@tiptap/core";
import { BubbleMenu } from "@tiptap/react/menus";
import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Button, Dialog, Field } from "@/ui/controls";
import type { IconName } from "@/ui/icon";
import { ActionMenu } from "@/ui/menu";
import { walk } from "../shared/document";
import {
  changeTable,
  formatAt,
  type InlineMark,
  insertFootnote,
  insertImage,
  insertTable,
  type LineKind,
  setBlock,
  setLink,
  type TableStep,
  type TextEdit,
  type TextFormat,
  toggleLines,
  toggleMark,
} from "../shared/markdown-edit";

/** Text styles, with the keys that choose them in both views. */
const BLOCKS = [
  { value: "paragraph", label: "Normal text", key: "0" },
  ...[1, 2, 3, 4].map((level) => ({ value: `h${level}`, label: `Heading ${level}`, key: `${level}` })),
  { value: "codeBlock", label: "Code block", key: "C" },
];
const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

/** One tab stop. Arrow keys move between controls, and Home and End reach the edges. */
function Bar({ label, children }: { label: string; children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  const items = () => [
    ...(bar.current?.querySelectorAll<HTMLElement>('button:not([role^="menuitem"])') ?? []),
  ];
  useEffect(() => {
    const all = items();
    // Controls come and go with the selection, so settle on one stop every time.
    const stop = all.find((item) => item.dataset.stop !== undefined) ?? all[0];
    for (const item of all) item.tabIndex = item === stop ? 0 : -1;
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
        // An open menu inside the bar moves focus by itself.
        if (!items().includes(event.target as HTMLElement)) return;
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

/** The Markdown text box, and how to change it as typing would. */
export interface SourceBox {
  box: RefObject<HTMLTextAreaElement | null>;
  edit: (change: TextEdit) => void;
}

interface ToolbarProps {
  /** The visual editor, while that is the view. */
  editor: Editor | null;
  /** The Markdown text, while that is the view. */
  source: SourceBox | null;
  /** The preview is shown, so there is nothing to format. */
  paused?: boolean;
  onAttach: (file: File) => Promise<string | null>;
  children?: ReactNode;
}

type Panel = { kind: "link"; href: string } | { kind: "image"; src: string | null; alt: string } | null;

const PLAIN: TextFormat = {
  marks: { bold: false, italic: false, strike: false, code: false },
  link: null,
  lines: { blockquote: false, bulletList: false, orderedList: false, taskList: false },
  table: false,
  block: "paragraph",
};

function visualFormat(editor: Editor): TextFormat {
  const is = (name: string) => editor.isActive(name);
  const level = [1, 2, 3, 4, 5, 6].find((size) => editor.isActive("heading", { level: size }));
  return {
    marks: { bold: is("bold"), italic: is("italic"), strike: is("strike"), code: is("code") },
    link: is("link") ? String(editor.getAttributes("link").href ?? "") : null,
    lines: {
      blockquote: is("blockquote"),
      bulletList: is("bulletList"),
      orderedList: is("orderedList"),
      taskList: is("taskList"),
    },
    table: is("table"),
    block: is("codeBlock") ? "codeBlock" : level ? `h${level}` : "paragraph",
  };
}

/** What the Markdown at the caret is. It waits for a short pause, so fast typing never waits for it. */
function useSourceFormat(box: SourceBox["box"] | undefined): TextFormat {
  const [format, setFormat] = useState(PLAIN);
  useEffect(() => {
    const area = box?.current;
    if (!area) return;
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const next = formatAt(area.value, area.selectionStart, area.selectionEnd);
        setFormat((before) => (JSON.stringify(before) === JSON.stringify(next) ? before : next));
      }, 60);
    };
    const moved = () => {
      if (document.activeElement === area) look();
    };
    look();
    document.addEventListener("selectionchange", moved);
    area.addEventListener("select", look);
    area.addEventListener("input", look);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", moved);
      area.removeEventListener("select", look);
      area.removeEventListener("input", look);
    };
  }, [box]);
  return format;
}

/** The same tools for both views. In Markdown they write the signs around the words. */
export function EditorToolbar({ editor, source, paused, onAttach, children }: ToolbarProps) {
  const [panel, setPanel] = useState<Panel>(null);
  const [isAttaching, setIsAttaching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const visual = useEditorState({
    editor,
    selector: ({ editor: current }) => (current && !current.isDestroyed ? visualFormat(current) : null),
  });
  const written = useSourceFormat(source?.box);
  const on = source ? written : (visual ?? PLAIN);
  const run = () => {
    // Tiptap focuses on the next frame. Focus now, so the first words typed after a tool are kept.
    editor!.view.focus();
    return editor!.chain().focus();
  };
  /** Change the Markdown at its selection. */
  const write = (change: (text: string, start: number, end: number) => TextEdit | null) => {
    const area = source?.box.current;
    const edit = area && change(area.value, area.selectionStart, area.selectionEnd);
    if (edit) source.edit(edit);
  };
  const act = (action: () => void) => () => {
    if (!paused) action();
  };
  const tool = (icon: IconName, name: string, action: () => void, pressed?: boolean) => (
    <Button
      kind="quiet"
      icon={icon}
      iconOnly={name}
      aria-pressed={pressed}
      aria-disabled={paused || undefined}
      onClick={act(action)}
    />
  );
  const mark = (icon: IconName, name: string, kind: InlineMark) =>
    tool(
      icon,
      name,
      () => (source ? write((...at) => toggleMark(...at, kind)) : run().toggleMark(kind).run()),
      on.marks[kind],
    );
  const LINES: Record<LineKind, () => void> = {
    blockquote: () => run().toggleBlockquote().run(),
    bulletList: () => run().toggleBulletList().run(),
    orderedList: () => run().toggleOrderedList().run(),
    taskList: () => run().toggleTaskList().run(),
  };
  const lines = (icon: IconName, name: string, kind: LineKind) =>
    tool(
      icon,
      name,
      () => (source ? write((...at) => toggleLines(...at, kind)) : LINES[kind]()),
      on.lines[kind],
    );
  const STEPS: Record<TableStep, () => void> = {
    addRow: () => run().addRowAfter().run(),
    addColumn: () => run().addColumnAfter().run(),
    deleteRow: () => run().deleteRow().run(),
    deleteColumn: () => run().deleteColumn().run(),
    deleteTable: () => run().deleteTable().run(),
  };
  const tableStep = (label: string, step: TableStep) => (
    <Button
      kind="quiet"
      aria-disabled={paused || undefined}
      onClick={act(() => (source ? write((text, start) => changeTable(text, start, step)) : STEPS[step]()))}
    >
      {label}
    </Button>
  );
  const styleAs = (value: string) => {
    if (source) write((...at) => setBlock(...at, value));
    else if (value === "codeBlock") run().setCodeBlock().run();
    else if (value === "paragraph") run().setParagraph().run();
    else
      run()
        .setHeading({ level: Number(value[1]) as 1 })
        .run();
  };
  const openLink = () => {
    setError(null);
    setPanel({ kind: "link", href: on.link ?? "" });
  };
  const addFootnote = () => {
    const used = new Set<string>();
    if (source) {
      const text = source.box.current?.value ?? "";
      for (const found of text.matchAll(/\[\^([^\]\s]+)\]/g)) used.add(found[1]!);
    } else {
      walk(editor!.getJSON() as never, (node) => {
        if (node.type.startsWith("footnote")) used.add(String(node.attrs?.label));
      });
    }
    let number = 1;
    while (used.has(String(number))) number++;
    const label = String(number);
    if (source) {
      write((text, _, end) => insertFootnote(text, end, label));
      return;
    }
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
    if (isAttaching) return;
    if (panel?.kind === "link") {
      const href = panel.href.trim();
      if (href && !/^(https?:\/\/|mailto:|#)/i.test(href)) {
        setError("Start the address with https://, http:// or mailto:.");
        return;
      }
      if (source) {
        // The open dialog keeps focus away from the text, so it closes first.
        flushSync(() => setPanel(null));
        write((...at) => setLink(...at, href));
        return;
      }
      if (!href) run().extendMarkRange("link").unsetLink().run();
      else if (editor!.state.selection.empty && on.link === null) {
        run()
          .insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] })
          .run();
      } else run().extendMarkRange("link").setLink({ href }).run();
    }
    if (panel?.kind === "image") {
      const chosen = file.current?.files?.[0];
      let src = panel.src;
      if (chosen) {
        setIsAttaching(true);
        src = await onAttach(chosen).finally(() => setIsAttaching(false));
        if (!src) {
          setError("That image could not be attached. Choose a PNG, JPEG or WebP under 10 MB.");
          return;
        }
      }
      if (!src) {
        setError("Choose an image file.");
        return;
      }
      const image = { src, alt: panel.alt.trim() };
      if (source) {
        flushSync(() => setPanel(null));
        write((_, start, end) => insertImage(start, end, image.src, image.alt));
        return;
      }
      run().insertContent({ type: "image", attrs: image }).run();
    }
    setPanel(null);
  };
  const openImage = () => {
    setError(null);
    const attrs = editor?.isActive("image") ? editor.getAttributes("image") : null;
    setPanel({ kind: "image", src: (attrs?.src as string) ?? null, alt: (attrs?.alt as string) ?? "" });
  };
  return (
    <>
      <Bar label="Formatting">
        <ActionMenu
          label="Text style"
          choice
          text={BLOCKS.find((block) => block.value === on.block)?.label ?? `Heading ${on.block[1]}`}
          items={BLOCKS.map(({ value, label, key }) => ({
            label,
            look: value,
            checked: value === on.block,
            keys: `${isMac() ? "Meta" : "Control"}+Alt+${key}`,
            unavailable: paused ? "Choose Markdown to change this." : undefined,
            onSelect: () => styleAs(value),
          }))}
        />
        <div className="toolbar-group" role="group" aria-label="Words">
          {mark("bold", "Bold", "bold")}
          {mark("italic", "Italic", "italic")}
          {mark("strike", "Strikethrough", "strike")}
          {mark("code", "Inline code", "code")}
          {tool("link", "Link", openLink, on.link !== null)}
        </div>
        <div className="toolbar-group" role="group" aria-label="Paragraphs">
          {lines("quote", "Block quotation", "blockquote")}
          {lines("list", "Bulleted list", "bulletList")}
          {lines("ordered", "Numbered list", "orderedList")}
          {lines("task", "Task list", "taskList")}
        </div>
        <div className="toolbar-group" role="group" aria-label="Insert">
          {on.table ? (
            <>
              {tableStep("Add row", "addRow")}
              {tableStep("Add column", "addColumn")}
              {tableStep("Remove row", "deleteRow")}
              {tableStep("Remove column", "deleteColumn")}
              {tableStep("Remove table", "deleteTable")}
            </>
          ) : (
            tool("table", "Table", () =>
              source
                ? write((text, _, end) => insertTable(text, end))
                : run().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run(),
            )
          )}
          {tool("image", "Image", openImage)}
          {tool("footnote", "Footnote", addFootnote)}
        </div>
        {children}
      </Bar>
      {editor && !source && (
        <BubbleMenu
          editor={editor}
          className="selection-tools"
          options={{ placement: "bottom" }}
          shouldShow={({ state }) =>
            isTextSelection(state.selection) && !state.selection.empty && editor.isEditable
          }
        >
          <Bar label="Selected text">
            {mark("bold", "Bold", "bold")}
            {mark("italic", "Italic", "italic")}
            {lines("quote", "Block quotation", "blockquote")}
            {tool("link", "Link", openLink, on.link !== null)}
          </Bar>
        </BubbleMenu>
      )}
      <Dialog
        title={panel?.kind === "image" ? "Image" : "Link"}
        open={panel !== null}
        onClose={() => setPanel(null)}
        busy={isAttaching}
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
                hint="PNG, JPEG or WebP, up to 10 MB."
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

interface ViewSwitchProps {
  view: "visual" | "markdown" | "preview";
  onView: (view: ViewSwitchProps["view"]) => void;
  /** Why the text cannot be converted now. */
  unavailable?: string;
}

const VIEWS = [
  { value: "visual", label: "Visual", icon: "essay" },
  { value: "markdown", label: "Markdown", icon: "markdown" },
  { value: "preview", label: "Preview", icon: "preview" },
] as const;

/** Visual or Markdown, and in Markdown a preview in the same place. */
export function ViewSwitch({ view, onView, unavailable }: ViewSwitchProps) {
  const why = useId();
  return (
    <div className="toolbar-views" role="group" aria-label="View">
      {VIEWS.filter(({ value }) => value !== "preview" || view !== "visual").map(({ value, label, icon }) => {
        // Only a change of format is held back. Reading the preview always works.
        const held = (value === "visual") !== (view === "visual") ? unavailable : undefined;
        return (
          <Button
            key={value}
            kind="quiet"
            icon={icon}
            aria-pressed={value === view}
            aria-disabled={held ? true : undefined}
            data-tip={held}
            aria-describedby={held ? why : undefined}
            onClick={() => {
              if (!held && value !== view) onView(value);
            }}
          >
            {label}
          </Button>
        );
      })}
      {unavailable && (
        <span id={why} hidden>
          {unavailable}
        </span>
      )}
    </div>
  );
}

/** A bar with only the views, for Markdown that is open for reading. */
export const ReadingBar = (props: ViewSwitchProps) => (
  <Bar label="Formatting">
    <ViewSwitch {...props} />
  </Bar>
);
