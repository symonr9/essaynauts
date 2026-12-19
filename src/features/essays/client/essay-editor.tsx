"use client";

import { type Editor, EditorContent, useEditor } from "@tiptap/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, apiBeacon, ApiError, messageOf } from "@/ui/api";
import { Button, Dialog, Message } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { guardLeaving } from "@/ui/leave-guard";
import { Loaded } from "@/ui/loaded";
import { useResource } from "@/ui/use-resource";
import {
  checkCitations,
  type Citation,
  citationBlocks,
  type CitationState,
  freeLabel,
} from "../shared/citations";
import { countWords, type DocNode, type EssayDocument, walk } from "../shared/document";
import { displayTitle, type Essay, type Presence, type QuoteSummary, type SaveInput } from "../shared/essays";
import { asDoc, type Switched, switchMode, toMarkdown } from "../shared/markdown";
import { EssaySidebar } from "./essay-sidebar";
import { cleanPaste, essayExtensions } from "./extensions";
import { attachImage, downloadEssay, downloadRaw } from "./files";
import { SaveQueue, type SaveState } from "./save-queue";
import { EditorToolbar } from "./toolbar";

/** Text that could not be saved before its page closed. It waits here until the essay opens again. */
const unsaved = new Map<string, { title: string; document: EssayDocument }>();

/** One name per browser tab, so reopening an essay here never looks like a second writer. */
const TAB = globalThis.crypto?.randomUUID?.() ?? "unnamed-tab";
/** How many editors this tab has open for an essay. A reload briefly overlaps the old one with the new one. */
const mounted = new Map<string, number>();

const PRESENCE_MS = 2000;
const MARKER = "\uE000";

interface Saved {
  revision: number;
  wordCount: number;
  modifiedAt: string;
  state: Essay["state"];
  unlocked: boolean;
}

export function EssayEditor({ id }: { id: string }) {
  const essay = useResource<Essay>(`/essays/${id}`);
  const [version, setVersion] = useState(0);
  const reload = async () => {
    await essay.reload();
    setVersion((current) => current + 1);
  };
  return (
    <Loaded resource={essay} what="essay">
      {(data) =>
        data.content.status === "ready" ? (
          <Workspace
            key={`${data.id}-${version}`}
            essay={data}
            initial={data.content.document}
            onReload={reload}
          />
        ) : (
          <Unreadable essay={data} content={data.content} onReload={reload} />
        )
      }
    </Loaded>
  );
}

function Unreadable(props: {
  essay: Essay;
  content: Exclude<Essay["content"], { status: "ready" }>;
  onReload: () => Promise<void>;
}) {
  const { essay, content, onReload } = props;
  const [error, setError] = useState<string | null>(null);
  const damaged = content.status === "damaged";
  const repair = async (document: EssayDocument) => {
    try {
      await api("PUT", `/essays/${essay.id}`, {
        operationId: crypto.randomUUID(),
        tab: TAB,
        baseRevision: essay.revision,
        title: essay.title,
        document,
        repair: true,
      } satisfies SaveInput);
      await onReload();
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  return (
    <section className="panel stack">
      <h1>{displayTitle(essay.title)}</h1>
      <Message tone="warn">
        {damaged
          ? "The saved copy of this essay is damaged. It was left unchanged."
          : "A newer version of Essaynauts wrote this essay. Open it there to edit it. It was left unchanged."}
      </Message>
      {error && <Message tone="bad">{error}</Message>}
      {damaged && content.fallback && (
        <p>
          An earlier copy from {new Date(content.fallback.at).toLocaleString()} opens correctly. Using it
          keeps the damaged copy too.
        </p>
      )}
      <div className="row">
        {damaged && content.fallback && (
          <Button kind="primary" onClick={() => void repair(content.fallback!.document)}>
            Use the earlier copy
          </Button>
        )}
        <Button icon="download" onClick={() => downloadRaw(essay.title, content.raw)}>
          Download what is stored
        </Button>
      </div>
    </section>
  );
}

const STATUS: Record<SaveState, string> = {
  saved: "Saved on this device",
  pending: "Not saved yet",
  saving: "Saving…",
  failed: "Not saved",
};

interface WorkspaceProps {
  essay: Essay;
  initial: EssayDocument;
  onReload: () => Promise<void>;
}

function Workspace({ essay: loaded, initial, onReload }: WorkspaceProps) {
  const [essay, setEssay] = useState(loaded);
  const [restored] = useState(() => unsaved.get(loaded.id));
  const [title, setTitle] = useState(restored?.title ?? loaded.title);
  const [document_, setDocument] = useState<EssayDocument>(restored?.document ?? initial);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [status, setStatus] = useState<{ state: SaveState; error?: string }>({ state: "saved" });
  const [writer, setWriter] = useState(true);
  const [closing, setClosing] = useState(false);
  const [words, setWords] = useState(loaded.wordCount);
  const [checked, setChecked] = useState<CitationState[]>([]);
  const [switching, setSwitching] = useState<Switched | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [focus, setFocus] = useState(false);
  const source = useRef<HTMLTextAreaElement>(null);
  const revision = useRef(loaded.revision);
  const converting = useRef(false);
  const citations = useRef<Citation[]>(loaded.citations);
  const caret = useRef<number | null>(null);
  const open = useRef({ title, document: document_, editor });
  const queue = useRef<SaveQueue<SaveInput> | null>(null);
  const readOnly = !writer || closing;

  /** The open text right now, including edits that React has not rendered. */
  const current = useCallback((): EssayDocument => {
    const { document: last, editor: live } = open.current;
    return last.mode === "visual" && live && !live.isDestroyed
      ? { v: 1, mode: "visual", content: live.getJSON() as DocNode }
      : last;
  }, []);
  const payload = useCallback(
    (): SaveInput => ({
      operationId: crypto.randomUUID(),
      tab: TAB,
      baseRevision: revision.current,
      title: open.current.title,
      document: current(),
      converting: converting.current,
    }),
    [current],
  );
  const accept = useCallback((saved: Saved) => {
    revision.current = saved.revision;
    converting.current = false;
    setWords(saved.wordCount);
    setEssay((before) => ({ ...before, ...saved }));
  }, []);

  useEffect(() => {
    open.current.editor = editor;
  }, [editor]);

  // The queue and presence reports live as long as this essay is open.
  useEffect(() => {
    const path = `/essays/${loaded.id}`;
    mounted.set(loaded.id, (mounted.get(loaded.id) ?? 0) + 1);
    const text = open.current;
    const saver = new SaveQueue<SaveInput>({
      read: payload,
      send: async (input) => accept(await api<Saved>("PUT", path, input)),
      onState: (state, error) => setStatus({ state, error: error ? messageOf(error) : undefined }),
      isUncertain: (error) => error instanceof ApiError && error.status === 0,
    });
    queue.current = saver;
    if (restored) saver.changed();
    let ended = false;
    let timer: ReturnType<typeof setTimeout>;
    const report = async (take = false): Promise<void> => {
      clearTimeout(timer);
      try {
        const answer = await api<Presence>("POST", `${path}/presence`, {
          tab: TAB,
          dirty: saver.dirty,
          take,
        });
        if (ended) return;
        setWriter(answer.writer);
        setClosing(answer.quitting);
        if (answer.quitting && saver.dirty && (await saver.flush())) return await report();
      } catch {
        // Saving reports its own failure. The next report tries again.
      }
      if (!ended) timer = setTimeout(() => void report(), PRESENCE_MS);
    };
    void report();
    const hide = () => {
      if (document.visibilityState === "hidden") void saver.flush().then(() => report());
    };
    const warn = (event: BeforeUnloadEvent) => {
      if (saver.dirty) event.preventDefault();
    };
    const release = () => apiBeacon(`${path}/presence`, { tab: TAB, dirty: false, release: true });
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("beforeunload", warn);
    window.addEventListener("pagehide", release);
    const unguard = guardLeaving(() => saver.flush());
    return () => {
      ended = true;
      clearTimeout(timer);
      unguard();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("pagehide", release);
      mounted.set(loaded.id, mounted.get(loaded.id)! - 1);
      const last = saver.dirty ? { title: text.title, document: current() } : null;
      if (last) unsaved.set(loaded.id, last);
      void saver.flush().then((saved) => {
        if (saved && unsaved.get(loaded.id) === last) unsaved.delete(loaded.id);
        if (!mounted.get(loaded.id)) release();
      });
    };
  }, [loaded.id, payload, accept, current, restored]);

  // Counting and checking read the whole essay, so they wait for a pause.
  const review = useRef<ReturnType<typeof setTimeout>>(undefined);
  const changed = useCallback(() => {
    queue.current?.changed();
    clearTimeout(review.current);
    review.current = setTimeout(() => {
      const doc = asDoc(current());
      setWords(countWords(doc, new Set(citations.current.map((item) => item.label.toLowerCase()))));
      setChecked(checkCitations(doc, citations.current));
    }, 500);
  }, [current]);
  useEffect(() => {
    // Reading the stored text once gives the sidebar its first result.
    setChecked(checkCitations(asDoc(initial), citations.current));
    return () => clearTimeout(review.current);
  }, [initial]);

  const show = (next: EssayDocument) => {
    open.current.document = next;
    setDocument(next);
  };

  useEffect(() => {
    const exit = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) setFocus(false);
    };
    document.documentElement.toggleAttribute("data-focus", focus);
    if (focus) window.addEventListener("keydown", exit);
    return () => {
      window.removeEventListener("keydown", exit);
      document.documentElement.removeAttribute("data-focus");
    };
  }, [focus]);

  // Put the caret back where it was in the other view.
  useEffect(() => {
    if (caret.current === null) return;
    if (document_.mode === "source" && source.current) {
      source.current.focus();
      source.current.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    } else if (document_.mode === "visual" && editor) {
      editor.commands.focus(Math.min(caret.current, editor.state.doc.content.size));
      caret.current = null;
    }
  }, [document_, editor]);

  const askSwitch = async () => {
    if (!(await queue.current!.flush())) return;
    const next = switchMode(current());
    if (next.issues.length) setSwitching(next);
    else applySwitch(next);
  };
  const applySwitch = (next: Switched) => {
    setSwitching(null);
    caret.current = 0;
    if (next.document.mode === "source" && editor) {
      const marked = editor.state.tr.insertText(MARKER).doc.toJSON() as DocNode;
      caret.current = Math.max(0, toMarkdown(marked).indexOf(MARKER));
    } else if (next.document.mode === "visual" && source.current) {
      const at = source.current.selectionStart;
      const text = source.current.value;
      const before = switchMode({ v: 1, mode: "source", content: text.slice(0, at) }).document;
      // Count the letters before the caret, then walk the new document to the same letter.
      if (before.mode === "visual") caret.current = -textLength(before.content);
    }
    converting.current = true;
    show(next.document);
    changed();
  };
  const ready = useCallback((created: Editor | null) => {
    if (created && caret.current !== null && caret.current < 0) {
      let left = -caret.current;
      let position = created.state.doc.content.size;
      created.state.doc.descendants((node, at) => {
        if (left < 0 || !node.isText) return left >= 0;
        if (left <= node.nodeSize) {
          position = at + left;
          left = -1;
        } else left -= node.nodeSize;
        return false;
      });
      caret.current = position;
    }
    setEditor(created);
  }, []);

  const insert = (visual: DocNode, text: string, entry?: DocNode) => {
    if (open.current.document.mode === "visual" && editor) {
      editor
        .chain()
        .focus()
        .insertContent([visual, { type: "paragraph" }])
        .command(({ tr, state }) => {
          if (entry) tr.insert(tr.doc.content.size, state.schema.nodeFromJSON(entry));
          return true;
        })
        .run();
      return;
    }
    const value = String(open.current.document.content);
    const at = source.current?.selectionEnd ?? value.length;
    const end = entry ? `\n\n${toMarkdown({ type: "doc", content: [entry] })}` : "";
    show({
      v: 1,
      mode: "source",
      content: `${value.slice(0, at)}\n\n${text}\n${value.slice(at)}`.replace(/\n*$/, "") + end,
    });
    changed();
  };
  const cite = async (quote: QuoteSummary) => {
    const taken = new Set(citations.current.map((item) => item.label));
    walk(asDoc(current()), (node) => {
      if (node.type.startsWith("footnote")) taken.add(String(node.attrs?.label));
    });
    const label = freeLabel(quote.book?.title ?? "source", taken);
    const citation = await api<Citation>("POST", `/essays/${essay.id}/citations`, {
      noteId: quote.id,
      label,
    });
    citations.current = [...citations.current, citation];
    const { quote: block, entry } = citationBlocks(citation.text, citation.label, citation.source);
    insert(block, toMarkdown({ type: "doc", content: [block] }), entry);
  };
  const attach = async (file: File) => {
    try {
      return (await attachImage(essay.id, file)).src;
    } catch (error) {
      setNotice(messageOf(error));
      return null;
    }
  };
  const act = async (action: "unlock" | "complete" | "draft") => {
    if (!(await queue.current!.flush()))
      throw new ApiError("unsaved", 0, "Save your text first, then retry.");
    accept(await api<Saved>("PUT", `/essays/${essay.id}`, { ...payload(), action }));
  };
  const setup = async (change: { type?: string | null; mini?: boolean; sidebarOpen?: boolean }) => {
    const next = await api<Partial<Essay>>("PATCH", `/essays/${essay.id}`, change);
    setEssay((before) => ({ ...before, ...next }));
  };
  const takeOver = async () => {
    const answer = await api<Presence>("POST", `/essays/${essay.id}/presence`, {
      tab: TAB,
      dirty: false,
      take: true,
    }).catch(() => null);
    if (!answer?.writer) setNotice("The other tab still has unsaved text. Return to it to finish saving.");
    else await onReload();
  };
  const download = async () => setNotice(await downloadEssay(open.current.title, current()));

  return (
    <div className="essay-layout" data-sidebar={essay.sidebarOpen ? "" : undefined}>
      <div className="stack essay-main">
        <div className="row row-between">
          <h1 className="visually-hidden">{displayTitle(title)}</h1>
          <span className="save-status" data-state={status.state} role="status">
            <Icon name={status.state === "failed" ? "warn" : status.state === "saved" ? "check" : "info"} />
            {STATUS[status.state]}
          </span>
          <div className="row">
            <Button onClick={() => void askSwitch()} aria-disabled={readOnly}>
              {document_.mode === "visual" ? "Edit Markdown" : "Edit visually"}
            </Button>
            {document_.mode === "source" && <Button onClick={() => setPreview(true)}>Preview</Button>}
            <Button icon="download" onClick={() => void download()}>
              Download
            </Button>
            <Button icon="focus" aria-pressed={focus} onClick={() => setFocus(!focus)}>
              {focus ? "Leave focus" : "Focus"}
            </Button>
            <Button
              icon="panel"
              iconOnly={essay.sidebarOpen ? "Hide sidebar" : "Show sidebar"}
              aria-expanded={essay.sidebarOpen}
              onClick={() =>
                void setup({ sidebarOpen: !essay.sidebarOpen }).catch((error) => setNotice(messageOf(error)))
              }
            />
          </div>
        </div>
        {status.state === "failed" && (
          <Message tone="bad">
            <p>{status.error} This tab still has your text.</p>
            <div className="row">
              <Button onClick={() => void queue.current?.flush()}>Retry</Button>
              <Button onClick={() => void download()}>Download this text</Button>
            </div>
          </Message>
        )}
        {restored && status.state !== "saved" && (
          <Message tone="warn">This text was not saved when you left. It is open here again.</Message>
        )}
        {!writer && (
          <Message tone="warn">
            <p>Another tab is writing this essay, so this one is for reading.</p>
            <div>
              <Button onClick={() => void takeOver()}>Write here instead</Button>
            </div>
          </Message>
        )}
        {closing && <Message tone="warn">Essaynauts is closing. Open it again to keep writing.</Message>}
        {notice && <Message>{notice}</Message>}
        <section className="panel essay-paper" aria-label="Essay">
          <input
            className="essay-title serif"
            aria-label="Essay title"
            placeholder="Untitled essay"
            maxLength={300}
            value={title}
            readOnly={readOnly}
            onChange={(event) => {
              setTitle(event.target.value);
              open.current.title = event.target.value;
              changed();
            }}
          />
          {document_.mode === "visual" ? (
            <VisualEditor
              content={document_.content}
              readOnly={readOnly}
              onReady={ready}
              onEdit={changed}
              onAttach={attach}
            />
          ) : (
            <textarea
              ref={source}
              className="essay-source"
              aria-label="Essay text in Markdown"
              dir="auto"
              spellCheck
              value={document_.content}
              readOnly={readOnly}
              onChange={(event) => {
                show({ v: 1, mode: "source", content: event.target.value });
                changed();
              }}
            />
          )}
          <p className="small quiet essay-count">
            {words} {words === 1 ? "word" : "words"}
          </p>
        </section>
      </div>
      {essay.sidebarOpen && (
        <EssaySidebar
          essay={essay}
          wordCount={words}
          citations={checked}
          readOnly={readOnly}
          onCite={cite}
          onChange={setup}
          onAction={act}
        />
      )}
      <Dialog title="Before you switch" open={switching !== null} onClose={() => setSwitching(null)}>
        <ul className="stack-tight">
          {switching?.issues.map((issue, index) => (
            <li key={index}>{issue.message}</li>
          ))}
        </ul>
        <p className="quiet">You can stay here and fix this, or download the text as it is now.</p>
        <div className="row">
          <Button kind="primary" onClick={() => setSwitching(null)}>
            Stay here
          </Button>
          <Button onClick={() => switching && applySwitch(switching)}>Switch anyway</Button>
          <Button onClick={() => void download()}>Download</Button>
        </div>
      </Dialog>
      <Dialog title="Preview" open={preview} onClose={() => setPreview(false)} wide>
        {preview && <VisualEditor content={asDoc(document_)} readOnly preview />}
      </Dialog>
      <p className="small essay-back">
        <Link href="/essays">All essays</Link>
      </p>
    </div>
  );
}

function textLength(node: DocNode): number {
  return node.type === "text"
    ? node.text!.length
    : (node.content ?? []).reduce((total, child) => total + textLength(child), 0);
}

/**
 * The editor keeps an empty line after a closing footnote, table or list. Include it from the start. Safari takes
 * focus in the middle of a command, and a line added at that moment makes the editor reject the command.
 */
const withLastLine = (doc: DocNode): DocNode =>
  doc.content?.at(-1)?.type === "paragraph"
    ? doc
    : { ...doc, content: [...(doc.content ?? []), { type: "paragraph" }] };

interface VisualProps {
  content: DocNode;
  readOnly: boolean;
  preview?: boolean;
  onReady?: (editor: Editor | null) => void;
  onEdit?: () => void;
  onAttach?: (file: File) => Promise<string | null>;
}

function VisualEditor({ content, readOnly, preview, onReady, onEdit, onAttach }: VisualProps) {
  const handlers = useRef({ onEdit, onAttach });
  useEffect(() => {
    handlers.current = { onEdit, onAttach };
  });
  const editor = useEditor({
    extensions: essayExtensions(),
    content: withLastLine(content),
    editable: !readOnly,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    injectCSS: false,
    onUpdate: () => handlers.current.onEdit?.(),
    editorProps: {
      attributes: {
        class: "essay-text serif",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": preview ? "Preview" : "Essay text",
        dir: "auto",
      },
      transformPastedHTML: cleanPaste,
      handlePaste: (_, event) => attachFiles(event.clipboardData?.files),
      handleDrop: (_, event) => attachFiles((event as DragEvent).dataTransfer?.files),
    },
  });
  const live = useRef<Editor | null>(null);
  function attachFiles(files?: FileList) {
    const pictures = [...(files ?? [])].filter((file) => file.type.startsWith("image/"));
    if (!pictures.length || !handlers.current.onAttach) return false;
    void (async () => {
      for (const picture of pictures) {
        const src = await handlers.current.onAttach!(picture);
        if (src)
          live.current
            ?.chain()
            .focus()
            .insertContent({ type: "image", attrs: { src, alt: "" } })
            .run();
      }
    })();
    return true;
  }
  useEffect(() => {
    live.current = editor;
    onReady?.(editor);
    return () => onReady?.(null);
  }, [editor, onReady]);
  useEffect(() => {
    if (editor && editor.isEditable === readOnly) editor.setEditable(!readOnly, false);
  }, [editor, readOnly]);
  return (
    <>
      {editor && !readOnly && onAttach && <EditorToolbar editor={editor} onAttach={onAttach} />}
      <EditorContent editor={editor} />
    </>
  );
}
