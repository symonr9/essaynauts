"use client";

import type { TextBlock } from "@/features/words/shared/repetition";
import { cleanWord } from "@/features/words/shared/words";
import { Selection } from "@tiptap/pm/state";
import { type Editor, EditorContent, useEditor } from "@tiptap/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, apiBeacon, ApiError, messageOf } from "@/ui/api";
import { Button, Dialog, Message } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { guardLeaving } from "@/ui/leave-guard";
import { Loaded } from "@/ui/loaded";
import { rescueFocus } from "@/ui/rescue-focus";
import { useResource } from "@/ui/use-resource";
import {
  checkCitations,
  type Citation,
  citationBlocks,
  type CitationState,
  findLooseReferences,
  freeLabel,
  type LooseReference,
} from "../shared/citations";
import { countWords, type DocNode, type EssayDocument, walk } from "../shared/document";
import { displayTitle, type Essay, type Presence, type SaveInput } from "../shared/essays";
import type { QuoteItem } from "@/features/notes/shared/notes";
import { asDoc, type Switched, switchMode, toMarkdown } from "../shared/markdown";
import { LinkedWriting } from "@/features/connections/client/linked-writing";
import { EssayBooks } from "./essay-books";
import { EssaySidebar } from "./essay-sidebar";
import {
  claim,
  discardOvertaken,
  finishSaving,
  keepOvertaken,
  overtakenText,
  resumeSaving,
  type Unsaved,
  waitingText,
} from "./closed-essays";
import { cleanPaste, essayExtensions } from "./extensions";
import { droppedQuote, isQuoteDrag } from "./quote-drag";
import type { EssayText, TextPlace } from "./word-tools";
import { attachImage, downloadEssay, downloadRaw } from "./files";
import { SaveQueue, type SaveState } from "./save-queue";
import { EditorToolbar } from "./toolbar";

/** One name per browser tab, so reopening an essay here never looks like a second writer. */
const TAB = globalThis.crypto?.randomUUID?.() ?? "unnamed-tab";
/** How many editors this tab has open for an essay. A reload briefly overlaps the old one with the new one. */
const mounted = new Map<string, number>();

const PRESENCE_MS = 2000;
/** The reply was lost, so the save may have been stored. */
const isUncertain = (error: unknown) => error instanceof ApiError && error.status === 0;
const MARKER = "\uE000";

interface Saved {
  revision: number;
  wordCount: number;
  modifiedAt: string;
  state: Essay["state"];
  unlocked: boolean;
}

export function EssayEditor({ id }: { id: string }) {
  const [opened, setOpened] = useState<{ waiting: Unsaved | null } | null>(null);
  useEffect(() => {
    let live = true;
    // Finish or collect an earlier save before reading the essay, so the revision read here is the last one.
    void waitingText(id).then((waiting) => live && setOpened({ waiting }));
    return () => {
      live = false;
      resumeSaving(id);
    };
  }, [id]);
  return opened && <OpenedEssay id={id} first={opened.waiting} />;
}

function OpenedEssay({ id, first }: { id: string; first: Unsaved | null }) {
  const essay = useResource<Essay>(`/essays/${id}`);
  const [version, setVersion] = useState(0);
  const [waiting, setWaiting] = useState(first);
  const reload = async () => {
    await essay.reload();
    setWaiting(await waitingText(id));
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
            waiting={waiting}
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

/** Stands for an image or reference inside a paragraph, so positions still match the document. */
const LEAF = "\ufffc";

const STATUS: Record<SaveState, string> = {
  saved: "Saved on this device",
  pending: "Not saved yet",
  saving: "Saving…",
  failed: "Not saved",
};

interface WorkspaceProps {
  essay: Essay;
  initial: EssayDocument;
  waiting: Unsaved | null;
  onReload: () => Promise<void>;
}

function Workspace({ essay: loaded, initial, waiting, onReload }: WorkspaceProps) {
  const [essay, setEssay] = useState(loaded);
  // Continue text that was never saved only if nothing newer was saved since. Otherwise offer it separately.
  const [restored] = useState(() => (waiting?.revision === loaded.revision ? waiting : null));
  const [overtaken, setOvertaken] = useState(() => {
    const kept = overtakenText(loaded.id);
    return waiting && !restored && !kept.includes(waiting) ? [...kept, waiting] : kept;
  });
  const [title, setTitle] = useState(restored?.title ?? loaded.title);
  const [document_, setDocument] = useState<EssayDocument>(restored?.document ?? initial);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [status, setStatus] = useState<SaveState>("saved");
  const [problem, setProblem] = useState<string | null>(null);
  const [recovered, setRecovered] = useState(false);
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
  const handedOver = useRef(false);
  const readOnly = !writer || closing;

  /** The open text right now, including edits that React has not rendered. */
  const current = useCallback((): EssayDocument => {
    const { document: last, editor: live } = open.current;
    return last.mode === "visual" && live && !live.isDestroyed
      ? { v: 1, mode: "visual", content: live.getJSON() as DocNode }
      : last;
  }, []);
  const action = useRef<SaveInput["action"]>(undefined);
  const refusal = useRef<unknown>(null);
  const payload = useCallback(
    (): SaveInput => ({
      operationId: crypto.randomUUID(),
      tab: TAB,
      baseRevision: revision.current,
      title: open.current.title,
      document: current(),
      converting: converting.current,
      action: action.current,
    }),
    [current],
  );
  const accept = useCallback((saved: Saved) => {
    revision.current = saved.revision;
    converting.current = false;
    action.current = undefined;
    setWords(saved.wordCount);
    setEssay((before) => ({ ...before, ...saved }));
  }, []);

  useEffect(() => {
    open.current.editor = editor;
  }, [editor]);

  const reload = useRef(onReload);
  useEffect(() => {
    reload.current = onReload;
  });
  /** Open the newer saved version. Text that this tab could not save is set aside for the writer. */
  const overtake = useCallback(async () => {
    const saver = queue.current!;
    await saver.stop();
    if (saver.dirty) {
      handedOver.current = true;
      const { title: unsavedTitle } = open.current;
      keepOvertaken(loaded.id, { title: unsavedTitle, document: current(), revision: revision.current });
    }
    await reload.current();
  }, [loaded.id, current]);

  // The queue and presence reports live as long as this essay is open.
  useEffect(() => {
    const path = `/essays/${loaded.id}`;
    mounted.set(loaded.id, (mounted.get(loaded.id) ?? 0) + 1);
    const text = open.current;
    const saver = new SaveQueue<SaveInput>({
      read: payload,
      send: async (input) => {
        try {
          accept(await api<Saved>("PUT", path, input));
        } catch (error) {
          refusal.current = error;
          // A refused unlock or completion must not hold back the next save of the text.
          if (!isUncertain(error)) action.current = undefined;
          throw error;
        }
      },
      onState: (state, error) => {
        setStatus(state);
        // The problem stays visible through later attempts, so it does not flicker while the writer types.
        if (state === "failed") setProblem(messageOf(error));
        if (state === "saved") setProblem(null);
      },
      isUncertain,
    });
    queue.current = saver;
    claim(loaded.id);
    if (restored) saver.changed();
    else if (waiting) keepOvertaken(loaded.id, waiting);
    let ended = false;
    let timer: ReturnType<typeof setTimeout>;
    let turn = 0;
    /** The page is going away. It is hidden only after that, and must not claim its turn again. */
    let leaving = false;
    const report = async (): Promise<void> => {
      clearTimeout(timer);
      if (leaving) return;
      const mine = ++turn;
      try {
        const answer = await api<Presence>("POST", `${path}/presence`, {
          tab: TAB,
          dirty: saver.dirty,
        });
        if (ended || mine !== turn) return;
        // Another tab saved since this one read the essay. Read it again before anyone types here.
        if (answer.writer && saver.settled && answer.revision > revision.current) return await overtake();
        setWriter(answer.writer);
        setClosing(answer.quitting);
        if (answer.quitting && saver.dirty && (await saver.flush())) return await report();
      } catch {
        // Saving reports its own failure. The next report tries again.
      }
      if (!ended && mine === turn) timer = setTimeout(() => void report(), PRESENCE_MS);
    };
    void report();
    const hide = () => {
      if (document.visibilityState === "hidden") void saver.flush().then(() => report());
    };
    const warn = (event: BeforeUnloadEvent) => {
      if (saver.dirty) event.preventDefault();
    };
    const release = () => apiBeacon(`${path}/presence`, { tab: TAB, dirty: false, release: true });
    const leave = () => {
      leaving = true;
      release();
    };
    const back = () => {
      if (!leaving) return;
      leaving = false;
      void report();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("beforeunload", warn);
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", back);
    const unguard = guardLeaving(() => saver.flush());
    return () => {
      ended = true;
      clearTimeout(timer);
      unguard();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", back);
      mounted.set(loaded.id, mounted.get(loaded.id)! - 1);
      // The visual editor is about to be destroyed. Keep its text where a late save will read it.
      text.document = current();
      text.editor = null;
      const onSaved = () => {
        if (!mounted.get(loaded.id)) release();
      };
      if (!saver.dirty) setTimeout(onSaved, 0);
      else if (!handedOver.current) {
        finishSaving(loaded.id, saver, {
          read: () => ({ title: text.title, document: text.document, revision: revision.current }),
          onWaiting: () => apiBeacon(`${path}/presence`, { tab: TAB, dirty: true }),
          onSaved,
        });
      }
    };
  }, [loaded.id, payload, accept, current, restored, waiting, overtake]);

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
    if (readOnly || !(await queue.current!.flush())) return;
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
        .command(({ tr }) => {
          // A quotation stands on its own, so it goes after a list, table or quotation and before the references.
          const { $from } = tr.selection;
          if ($from.depth < 2) return true;
          let at = $from.after(1);
          if ($from.node(1).type.name === "footnoteDefinition") {
            at = tr.doc.content.size;
            tr.doc.forEach((node, offset) => {
              if (node.type.name === "footnoteDefinition") at = Math.min(at, offset);
            });
          }
          tr.insert(at, tr.doc.type.schema.nodes.paragraph!.create());
          tr.setSelection(Selection.near(tr.doc.resolve(at + 1)));
          return true;
        })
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
  const cite = async (quote: QuoteItem) => {
    const taken = new Set(citations.current.map((item) => item.label));
    walk(asDoc(current()), (node) => {
      if (node.type.startsWith("footnote")) taken.add(String(node.attrs?.label));
    });
    const label = freeLabel(quote.book?.title ?? "source", taken);
    const citation = await api<Citation>("POST", `/essays/${essay.id}/citations`, {
      noteId: quote.noteId,
      label,
      start: quote.start,
      end: quote.end,
      words: quote.text,
    });
    citations.current = [...citations.current, citation];
    if (quote.book) {
      const cited = { ...quote.book, chosen: false, cited: true };
      setEssay((before) => ({
        ...before,
        books: before.books.some((book) => book.id === cited.id)
          ? before.books.map((book) => (book.id === cited.id ? { ...book, cited: true } : book))
          : [...before.books, cited],
      }));
    }
    const { quote: block, entry } = citationBlocks(citation.text, citation.label, citation.source);
    insert(block, toMarkdown({ type: "doc", content: [block] }), entry);
  };
  const relink = async ({ label, noteId, start, end, text }: LooseReference) => {
    const citation = await api<Citation>("POST", `/essays/${essay.id}/citations`, {
      noteId,
      label,
      start,
      end,
      words: text,
      relink: true,
    });
    citations.current = [...citations.current.filter((item) => item.id !== citation.id), citation];
    setChecked(checkCitations(asDoc(current()), citations.current));
  };
  const dropQuote = () => {
    const quote = droppedQuote();
    if (quote && !readOnly) cite(quote).catch((error) => setNotice(messageOf(error)));
  };
  // What the word tools read and change. A place is used only while the same words are still there.
  const textAt = (start: number, end: number): string => {
    if (open.current.document.mode === "source") return open.current.document.content.slice(start, end);
    const size = editor?.state.doc.content.size ?? 0;
    return start <= end && end <= size ? editor!.state.doc.textBetween(start, end, "\n", LEAF) : "";
  };
  const isStill = ({ start, end, text }: TextPlace) => cleanWord(textAt(start, end)) === cleanWord(text);
  const essayText: EssayText = {
    selected: () => {
      const box = source.current;
      const isSource = open.current.document.mode === "source";
      if (isSource ? !box : !editor) return null;
      let start = isSource ? box!.selectionStart : editor!.state.selection.from;
      let end = isSource ? box!.selectionEnd : editor!.state.selection.to;
      const isLetter = (text: string) => /^[\p{L}\p{N}\p{M}'’-]$/u.test(text);
      if (start === end) {
        while (isLetter(textAt(start - 1, start))) start--;
        while (isLetter(textAt(end, end + 1))) end++;
      }
      const text = textAt(start, end);
      // Spaces and punctuation around the word stay in the essay.
      const before = /^[^\p{L}\p{N}]*/u.exec(text)![0].length;
      const after = /[^\p{L}\p{N}]*$/u.exec(text.slice(before))![0].length;
      const word = text.slice(before, text.length - after);
      return word ? { start: start + before, end: end - after, text: word } : null;
    },
    blocks: () => {
      const last = open.current.document;
      const blocks: TextBlock[] = [];
      if (last.mode === "source") {
        for (const part of last.content.matchAll(/(?:.+(?:\n|$))+/g)) {
          blocks.push({ text: part[0], start: part.index });
        }
      } else {
        editor?.state.doc.descendants((node, at) => {
          if (!node.isTextblock) return true;
          const text = node.textBetween(0, node.content.size, "\n", LEAF);
          if (!node.type.spec.code) blocks.push({ text, start: at + 1 });
          return false;
        });
      }
      return blocks;
    },
    show: (place) => {
      if (!isStill(place)) return false;
      if (open.current.document.mode === "source") {
        source.current?.focus();
        source.current?.setSelectionRange(place.start, place.end);
      } else {
        editor!.chain().focus().setTextSelection({ from: place.start, to: place.end }).scrollIntoView().run();
      }
      return true;
    },
    replace: (place, text) => {
      if (readOnly || !isStill(place)) return false;
      const end = place.start + text.length;
      if (open.current.document.mode === "source") {
        const value = open.current.document.content;
        show({ v: 1, mode: "source", content: value.slice(0, place.start) + text + value.slice(place.end) });
        changed();
        requestAnimationFrame(() => {
          source.current?.focus();
          source.current?.setSelectionRange(place.start, end);
        });
        return true;
      }
      return editor!
        .chain()
        .focus()
        .command(({ tr }) => {
          tr.insertText(text, place.start, place.end);
          return true;
        })
        .setTextSelection({ from: place.start, to: end })
        .run();
    },
  };
  const attach = async (file: File) => {
    try {
      return (await attachImage(essay.id, file)).src;
    } catch (error) {
      setNotice(messageOf(error));
      return null;
    }
  };
  const act = async (wanted: "unlock" | "complete" | "draft") => {
    const saver = queue.current!;
    if (!(await saver.flush())) throw new ApiError("unsaved", 0, "Save your text first, then retry.");
    // The request goes through the queue, so a lost reply is repeated and recognized like any other save.
    action.current = wanted;
    saver.changed();
    if (await saver.flush()) return;
    const reason = refusal.current;
    if (!isUncertain(reason)) await saver.flush();
    throw reason;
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
    if (!answer?.writer) {
      setNotice("The other tab still has unsaved text. Return to it to finish saving.");
      return;
    }
    const saver = queue.current!;
    // Nothing else was saved meanwhile, so this tab can simply continue.
    if (saver.dirty && (await saver.flush())) {
      setWriter(true);
      return;
    }
    await overtake();
  };
  const shown: SaveState = problem && status !== "saved" ? "failed" : status;
  const retry = async () => {
    if (!(await queue.current!.flush())) return;
    setRecovered(true);
    rescueFocus(() => document.querySelector<HTMLElement>(".essay-text, .essay-source"));
  };
  const download = async () => setNotice(await downloadEssay(open.current.title, current()));

  return (
    <div className="essay-layout" data-sidebar={essay.sidebarOpen ? "" : undefined}>
      <div className="stack essay-main">
        <div className="row row-between">
          <h1 className="visually-hidden">{displayTitle(title)}</h1>
          <span className="save-status" data-state={shown}>
            <Icon name={shown === "failed" ? "warn" : shown === "saved" ? "check" : "info"} />
            {STATUS[shown]}
          </span>
          {/* Every autosave would be too much to hear. Announce only that a problem is over. */}
          <span className="visually-hidden" role="status">
            {recovered && !problem ? "Your text is saved again." : ""}
          </span>
          <div className="row">
            <Button onClick={() => void askSwitch()} aria-disabled={readOnly}>
              {document_.mode === "visual" ? "Edit Markdown" : "Edit visually"}
            </Button>
            {document_.mode === "source" && <Button onClick={() => setPreview(true)}>Preview</Button>}
            <Button icon="download" onClick={() => void download()}>
              Download
            </Button>
            <Button icon="focus" onClick={() => setFocus(!focus)}>
              {focus ? "Leave focus" : "Focus"}
            </Button>
            {!focus && (
              <Button
                icon="panel"
                iconOnly={essay.sidebarOpen ? "Hide sidebar" : "Show sidebar"}
                aria-expanded={essay.sidebarOpen}
                onClick={() =>
                  void setup({ sidebarOpen: !essay.sidebarOpen }).catch((error) =>
                    setNotice(messageOf(error)),
                  )
                }
              />
            )}
          </div>
        </div>
        {restored && status !== "saved" && (
          <Message tone="warn">This text was not saved when you left. It is open here again.</Message>
        )}
        {overtaken.map((text, index) => (
          <Message key={index} tone="warn">
            <p>
              A newer version was saved while this tab held text that was not. The newer version is open here.
              Your unsaved text stays in this tab until you decide.
            </p>
            <div className="row">
              <Button onClick={() => void downloadEssay(text.title, text.document).then(setNotice)}>
                Download the unsaved text
              </Button>
              <Button
                onClick={() => {
                  discardOvertaken(essay.id, text);
                  setOvertaken(overtakenText(essay.id));
                }}
              >
                Discard it
              </Button>
            </div>
          </Message>
        ))}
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
        <EssayBooks
          essayId={essay.id}
          books={essay.books}
          startedFrom={essay.startedFrom}
          readOnly={readOnly}
          onChange={(books) => setEssay((before) => ({ ...before, books }))}
        />
        <details className="card essay-books">
          <summary>
            <strong>Linked writing</strong>
          </summary>
          <LinkedWriting kind="essay" id={essay.id} readOnly={readOnly} />
        </details>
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
              onDropQuote={dropQuote}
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
              onDragOver={(event) => isQuoteDrag(event.dataTransfer) && event.preventDefault()}
              onDrop={(event) => {
                if (!isQuoteDrag(event.dataTransfer)) return;
                event.preventDefault();
                const box = event.currentTarget;
                const at = document.caretPositionFromPoint?.(event.clientX, event.clientY);
                if (at?.offsetNode === box) box.setSelectionRange(at.offset, at.offset);
                dropQuote();
              }}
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
        {problem && (
          <div className="save-problem">
            <Message tone="bad">
              <p>{problem} This tab still has your text.</p>
              <div className="row">
                <Button onClick={() => void retry()}>Retry</Button>
                <Button onClick={() => void download()}>Download this text</Button>
              </div>
            </Message>
          </div>
        )}
      </div>
      {essay.sidebarOpen && (
        <EssaySidebar
          essay={essay}
          wordCount={words}
          citations={checked}
          readOnly={readOnly}
          text={essayText}
          onCite={cite}
          findLoose={(quotes) => findLooseReferences(asDoc(current()), citations.current, quotes)}
          onRelink={relink}
          onChange={setup}
          onTags={(tags) => setEssay((before) => ({ ...before, tags }))}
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
          {!switching?.issues.some((issue) => issue.kind === "blocked") && (
            <Button onClick={() => switching && applySwitch(switching)}>Switch anyway</Button>
          )}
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
  /** A Quote from the sidebar was dropped, and the cursor is where it landed. */
  onDropQuote?: () => void;
}

function VisualEditor({ content, readOnly, preview, onReady, onEdit, onAttach, onDropQuote }: VisualProps) {
  const handlers = useRef({ onEdit, onAttach, onDropQuote });
  useEffect(() => {
    handlers.current = { onEdit, onAttach, onDropQuote };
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
      // Keep the caret clear of the toolbar that stays at the top.
      scrollThreshold: { top: 96, right: 0, bottom: 96, left: 0 },
      scrollMargin: { top: 112, right: 5, bottom: 112, left: 5 },
      transformPastedHTML: cleanPaste,
      handlePaste: (_, event) => attachFiles(event.clipboardData?.files),
      handleDrop: (view, event) => {
        const { dataTransfer, clientX, clientY } = event as DragEvent;
        if (!isQuoteDrag(dataTransfer)) return attachFiles(dataTransfer?.files);
        event.preventDefault();
        const at = view.posAtCoords({ left: clientX, top: clientY });
        if (at) {
          const { tr } = view.state;
          view.dispatch(tr.setSelection(Selection.near(tr.doc.resolve(at.pos))));
        }
        handlers.current.onDropQuote?.();
        return true;
      },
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
