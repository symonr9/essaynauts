"use client";

import type { TextBlock } from "@/features/words/shared/repetition";
import { cleanWord } from "@/features/words/shared/words";
import type { Node as DocumentNode } from "@tiptap/pm/model";
import { Selection, TextSelection } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import { type Editor, EditorContent, useEditor } from "@tiptap/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type KeyboardEvent as KeyPress, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { api, apiBeacon, ApiError, messageOf } from "@/ui/api";
import { onChanged } from "@/ui/changes";
import { BackLink } from "@/ui/back-link";
import { Button, DiscardButton, Message } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { guardLeaving } from "@/ui/leave-guard";
import { Loaded } from "@/ui/loaded";
import { ActionMenu, type MenuItem } from "@/ui/menu";
import { focusSoon, rescueFocus } from "@/ui/rescue-focus";
import { showToast } from "@/ui/toast";
import { isTyping } from "@/ui/typing";
import { leaveFor } from "@/ui/use-kept";
import { useResource } from "@/ui/use-resource";
import {
  checkCitations,
  type Citation,
  citationBlocks,
  type CitationState,
  findLooseReferences,
  freeLabel,
  type LooseReference,
  usedLabels,
} from "../shared/citations";
import { countWords, type DocNode, type EssayDocument, ownWords, walk } from "../shared/document";
import { displayTitle, type Essay, type Presence, type SaveInput } from "../shared/essays";
import type { QuoteItem } from "@/features/notes/shared/notes";
import { headingsOf, type Section } from "../shared/outlines";
import { OutlinePreview, SaveOutline } from "./outlines";
import { asDoc, quotationPoint, switchMode, toMarkdown } from "../shared/markdown";
import { continueLine, type InlineMark, setBlock, type TextEdit, toggleMark } from "../shared/markdown-edit";
import type { Start } from "@/features/connections/client/reflections";
import { type Challenge, challenge } from "@/features/connections/shared/challenges";
import { asClaim, MAX_CLAIM } from "@/features/connections/shared/connections";
import { EssayPill, useEssayWorlds } from "@/features/worlds/client/essay-worlds";
import { Portrait } from "@/features/worlds/client/art";
import { placeFinds } from "@/features/worlds/client/placing";
import { TIER_LABEL } from "@/features/worlds/shared/random";
import { shownName } from "@/features/worlds/shared/worlds";
import { HelpButton } from "@/features/help/client/help-button";
import { EssayBooks } from "./essay-books";
import { essayMaterial, EssaySidebar, type SidebarTab } from "./essay-sidebar";
import { MOVES, moveEssay, moveItem, type MoveName, MoveQuestion } from "./moves";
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
import { type EssayText, MAX_WORD, type TextPlace } from "./word-tools";
import { attachImage, copyEssay, downloadAs, downloadEssay, downloadRaw } from "./files";
import { SaveQueue, type SaveState } from "./save-queue";
import { EditorToolbar, ReadingBar, ViewSwitch } from "./toolbar";

/** Back to the text after a button that had focus went away. Text that is only for reading takes no focus. */
const toText = () =>
  rescueFocus(
    () =>
      document.querySelector<HTMLElement>(
        '.essay-text[contenteditable="true"], .essay-source:not([hidden])',
      ) ?? document.querySelector<HTMLElement>(".essay-title"),
  );

/** Shown while the server waits for every tab to save. */
const PAUSED = "Essaynauts is closing or restoring a backup. You can keep writing once it’s back.";

/** One name per browser tab, so reopening an essay here never looks like a second writer. */
const TAB = globalThis.crypto?.randomUUID?.() ?? "unnamed-tab";
/** How many editors this tab has open for an essay. A reload briefly overlaps the old one with the new one. */
const mounted = new Map<string, number>();

const PRESENCE_MS = 2000;
/** The reply was lost, so the save may have been stored. */
/** No reply, or a repeated save that was refused before the server compared it with the first. */
const isUncertain = (error: unknown, isRepeat = false) =>
  error instanceof ApiError &&
  (error.status === 0 || (isRepeat && ([401, 403].includes(error.status) || error.status >= 500)));
const MARKER = "\uE000";
/** How much of the window the header and toolbar cover. The caret is kept clear of them. */
let covered = 112;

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
  const essay = useResource<Essay>(`/essays/${id}`, { still: true });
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
          ? "This essay’s file is damaged, so it can’t be opened. We haven’t changed it."
          : "This essay was saved by a newer version of Essaynauts. We haven’t changed it. Update the app to edit it."}
      </Message>
      {error && <Message tone="bad">{error}</Message>}
      {damaged && content.fallback && (
        <p>
          An earlier copy from {new Date(content.fallback.at).toLocaleString()} still works. If you use it,
          we’ll keep the damaged copy too.
        </p>
      )}
      <div className="row">
        {damaged && content.fallback && (
          <Button kind="primary" onClick={() => void repair(content.fallback!.document)}>
            Use the earlier copy
          </Button>
        )}
        <Button icon="download" onClick={() => downloadRaw(essay.title, content.raw)}>
          {damaged ? "Download the damaged copy" : "Download a copy"}
        </Button>
      </div>
    </section>
  );
}

/** Stands for an image or reference inside a paragraph, so positions still match the document. */
const LEAF = "\ufffc";

const STATUS: Record<SaveState, string> = {
  saved: "Saved",
  pending: "Unsaved changes",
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
  /** Why the server is not taking changes from this page, if it is not. */
  const [closing, setClosing] = useState<string | null>(null);
  const [words, setWords] = useState(loaded.wordCount);
  /** The text and citations as they were at the last pause in typing. */
  const [reviewed, setReviewed] = useState<{ doc: DocNode; citations: Citation[] } | null>(null);
  const checked = useMemo(
    (): CitationState[] => (reviewed ? checkCitations(reviewed.doc, reviewed.citations) : []),
    [reviewed],
  );
  const findLoose = useCallback(
    (quotes: QuoteItem[]) => (reviewed ? findLooseReferences(reviewed.doc, reviewed.citations, quotes) : []),
    [reviewed],
  );
  /** The text exactly as it was before the last switch. Switching back without an edit returns to it. */
  const origin = useRef<{ before: EssayDocument; edits: number } | null>(null);
  const edits = useRef(0);
  const [notice, setNotice] = useState<string | null>(null);
  /** Why the essay could not move. */
  const [moveError, setMoveError] = useState<string | null>(null);
  /** The works the writer chose, and those the text cites now. The saved list may be older than the text. */
  const books = useMemo(() => {
    if (!reviewed) return essay.books;
    const labels = usedLabels(reviewed.doc);
    const cited = new Map(
      reviewed.citations.flatMap(({ label, book }) =>
        book && labels.has(label.toLowerCase()) ? [[book.id, book] as const] : [],
      ),
    );
    const chosen = essay.books.filter((book) => book.chosen);
    const isChosen = new Set(chosen.map((book) => book.id));
    return [
      ...chosen.map((book) => ({ ...book, cited: cited.has(book.id) })),
      ...[...cited.values()]
        .filter((book) => !isChosen.has(book.id))
        .sort((one, other) => one.title.localeCompare(other.title))
        .map((book) => ({ ...book, chosen: false, cited: true })),
    ];
  }, [essay.books, reviewed]);
  const works = JSON.stringify(books.map((book) => book.id).sort());
  /** Art is read from the saved copy, so it is read again at the first save after the works changed. */
  const [seenWorks, setSeenWorks] = useState(works);
  const [hasNewWorks, setHasNewWorks] = useState(false);
  const [savedWorks, setSavedWorks] = useState(0);
  if (seenWorks !== works) {
    setSeenWorks(works);
    setHasNewWorks(true);
  } else if (hasNewWorks && status === "saved") {
    setHasNewWorks(false);
    setSavedWorks(savedWorks + 1);
  }
  const { data: worlds, busy: isArtBusy } = useEssayWorlds(
    essay.id,
    JSON.stringify([essay.unlocked, essay.state, works, savedWorks]),
  );
  const [isPicking, setPicking] = useState(false);
  /** Only the press that unlocked it asks where it should live. Any later visit leaves that to the writer. */
  const justUnlocked = useRef(false);
  const newcomer = !isArtBusy ? worlds?.creature?.found : null;
  const hasPlanets = (worlds?.suggested.length ?? 0) > 0;
  useEffect(() => {
    if (!newcomer || !justUnlocked.current) return;
    justUnlocked.current = false;
    if (!hasPlanets || newcomer.planet) return;
    const place = () => placeFinds([newcomer], { isNew: true });
    // The writer may have gone on writing while it was made, and a window would take the words.
    if (!isTyping()) return place();
    showToast({
      picture: <Portrait specimen={newcomer} />,
      title: `You discovered ${shownName(newcomer)}`,
      text: `${TIER_LABEL[newcomer.tier]} Fauna, unlocked from this essay`,
      action: { label: "Place", icon: "place", onSelect: place },
      isLasting: true,
    });
  }, [newcomer, hasPlanets]);
  /** Markdown is shown as it will read, in the same place. */
  const [preview, setPreview] = useState(false);
  /** The headings to choose from while saving an outline. */
  const [outlining, setOutlining] = useState<{ title: string; sections: Section[] } | null>(null);
  const [focus, setFocus] = useState(false);
  /** Focus begins without the sidebar. Opening it there is for now, and the saved choice stays as it was. */
  const [focusSidebar, setFocusSidebar] = useState(false);
  const hasSidebar = focus ? focusSidebar : essay.sidebarOpen;
  const source = useRef<HTMLTextAreaElement>(null);
  const revision = useRef(loaded.revision);
  const converting = useRef(false);
  const citations = useRef<Citation[]>(loaded.citations);
  const caret = useRef<number | null>(null);
  const open = useRef({ title, document: document_, editor });
  const queue = useRef<SaveQueue<SaveInput> | null>(null);
  /** The writer typed before the queue was ready, so it has to be told once it is. */
  const isEarly = useRef(false);
  const handedOver = useRef(false);
  /** A newer version is loading into this tab. Words typed now would belong to neither version. */
  const [isReplaced, setReplaced] = useState(false);
  /** The essay is on its way elsewhere. Words typed now could miss it. */
  const [isLeaving, setLeaving] = useState(false);
  const readOnly = !writer || !!closing || isReplaced || isLeaving;
  const mayWrite = useRef(!readOnly);
  useEffect(() => {
    mayWrite.current = !readOnly;
  });
  const citing = useRef<Promise<void>>(Promise.resolve());
  /** Goes up when links change, so the sidebar looks again. */
  const [linked, setLinked] = useState(0);
  const [tab, setTab] = useState<SidebarTab>("essay");
  const [reflecting, setReflecting] = useState<Start | null>(null);
  const [asked, setAsked] = useState<Challenge | null>(null);
  const router = useRouter();
  /** The move the writer is being asked about. */
  const [moving, setMoving] = useState<MoveName | null>(null);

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
    isEarly.current = false;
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
    flushSync(() => setReplaced(true));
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
    if (restored || isEarly.current) saver.changed();
    if (waiting && !restored) keepOvertaken(loaded.id, waiting);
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
        setClosing(answer.quitting ? PAUSED : null);
        if (answer.quitting && saver.dirty && (await saver.flush())) return await report();
      } catch (reason) {
        // A restore replaced the library this page came from, so nothing here can be saved until it is loaded again.
        if (!ended && reason instanceof ApiError && reason.code === "library_replaced") {
          setClosing(messageOf(reason));
          return;
        }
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
  const changed = useCallback(
    (what?: "title") => {
      // A new title leaves the text as it was, so an unchanged switch back stays exact.
      if (what !== "title") edits.current++;
      if (queue.current) queue.current.changed();
      else {
        isEarly.current = true;
        setStatus("pending");
      }
      clearTimeout(review.current);
      review.current = setTimeout(() => {
        const doc = asDoc(current());
        setWords(countWords(doc, new Set(citations.current.map((item) => item.label.toLowerCase()))));
        setReviewed({ doc, citations: citations.current });
      }, 500);
    },
    [current],
  );
  useEffect(() => {
    // Reading the stored text once gives the sidebar its first result.
    setReviewed({ doc: asDoc(restored?.document ?? initial), citations: citations.current });
    return () => clearTimeout(review.current);
  }, [initial, restored]);
  /** Counts the times the works or citations were read or changed, so an answer that comes late is dropped. */
  const reads = useRef(0);
  /** What the server knows of the works and each citation. The text stays as it is. */
  const refreshCitations = useCallback(() => {
    const read = ++reads.current;
    void api<Essay>("GET", `/essays/${loaded.id}`).then(
      (next) => {
        if (read !== reads.current) return;
        // A work may have been merged into another in a window or another tab.
        setEssay((before) => ({ ...before, books: next.books }));
        const known = new Map(next.citations.map((item) => [item.id, item]));
        citations.current = citations.current.map((item) => known.get(item.id) ?? item);
        setReviewed((now) => now && { ...now, citations: citations.current });
      },
      // The next visit checks again.
      () => {},
    );
  }, [loaded.id]);
  // A window over the essay may have changed a Quote it cites.
  useEffect(() => onChanged(refreshCitations), [refreshCitations]);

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

  /** Change between Visual and Markdown. Only text that cannot be shown visually at all stays where it is. */
  const switchView = async () => {
    if (readOnly) return;
    setNotice(null);
    const { mode } = current();
    if (!(await queue.current!.flush())) {
      setNotice("Your text needs to save before you can switch. Try saving again.");
      return;
    }
    const before = current();
    // While the save ran, a second press may have switched already, or another tab may have taken over.
    if (!mayWrite.current || before.mode !== mode) return;
    const next = switchMode(before);
    const blocked = next.issues.find((issue) => issue.kind === "blocked");
    if (blocked) {
      setNotice(blocked.message);
      return;
    }
    const back = origin.current;
    const untouched = back !== null && back.edits === edits.current && back.before.mode !== before.mode;
    caret.current = 0;
    if (before.mode === "visual" && editor) {
      const marked = editor.state.tr.insertText(MARKER).doc.toJSON() as DocNode;
      caret.current = Math.max(0, toMarkdown(marked).indexOf(MARKER));
    } else if (before.mode === "source" && source.current) {
      const at = source.current.selectionStart;
      const start = switchMode({ v: 1, mode: "source", content: before.content.slice(0, at) }).document;
      // Count the letters before the caret, then walk the new document to the same letter.
      if (start.mode === "visual") caret.current = -textLength(start.content);
    }
    converting.current = true;
    setPreview(false);
    show(untouched ? back.before : next.document);
    changed();
    origin.current = { before, edits: edits.current };
    // The switch never waits for an answer. Say what it left out, so nothing goes missing without a word.
    const removed = untouched ? [] : next.issues.filter((issue) => issue.kind === "removed");
    if (removed.length) {
      const said = removed.map((issue) => issue.message).join(" ");
      setNotice(
        `${said} Choose ${before.mode === "source" ? "Markdown" : "Visual"} before you type to have it back.`,
      );
    }
  };
  /** The preview takes the place of the Markdown, so anything that changes the text returns to it first. */
  const toWriting = () => {
    if (source.current?.hidden) flushSync(() => setPreview(false));
  };
  const choose = (view: "visual" | "markdown" | "preview") => {
    if ((view === "visual") !== (document_.mode === "visual")) return void switchView();
    setPreview(view === "preview");
    if (view === "markdown") focusSoon(".essay-source:not([hidden])");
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

  /** Change Markdown as typing would, so undo still works. */
  const typeInto = (start: number, end: number, text: string) => {
    const box = source.current!;
    toWriting();
    box.focus();
    box.setSelectionRange(start, end);
    if (!text && start === end) return;
    // Setting the value from a script empties the undo history. No newer command keeps it.
    if (document.execCommand(text ? "insertText" : "delete", false, text)) return;
    const value = box.value;
    show({ v: 1, mode: "source", content: value.slice(0, start) + text + value.slice(end) });
    changed();
  };
  const edit = ({ start, end, text, select }: TextEdit) => {
    // An image can finish uploading after another tab took over.
    if (!mayWrite.current) return;
    typeInto(start, end, text);
    source.current?.setSelectionRange(...select);
  };
  /** The keys that Markdown writers expect. The visual editor has the same ones. */
  const onSourceKey = (event: KeyPress<HTMLTextAreaElement>) => {
    if (readOnly || event.nativeEvent.isComposing) return;
    const { value, selectionStart: start, selectionEnd: end } = event.currentTarget;
    const isCommand = (event.ctrlKey || event.metaKey) && !event.getModifierState("AltGraph");
    let change: TextEdit | null = null;
    if (event.key === "Enter" && !event.shiftKey && !isCommand && !event.altKey && start === end) {
      change = continueLine(value, start);
    } else if (isCommand && event.altKey) {
      const block = /^Digit([0-4])$/.exec(event.code)?.[1];
      if (block) change = setBlock(value, start, end, block === "0" ? "paragraph" : `h${block}`);
      else if (event.code === "KeyC") change = setBlock(value, start, end, "codeBlock");
    } else if (isCommand) {
      const marks: Record<string, InlineMark> = event.shiftKey
        ? { s: "strike" }
        : { b: "bold", i: "italic", e: "code" };
      const mark = marks[event.key.toLowerCase()];
      if (!mark) return;
      event.preventDefault();
      change = toggleMark(value, start, end, mark);
    }
    if (!change) return;
    event.preventDefault();
    edit(change);
  };
  /** The current view is on the page. A new one needs a moment after a switch. */
  const isOpen = () => {
    const { document: last, editor: live } = open.current;
    return last.mode === "source" ? source.current !== null : live !== null && !live.isDestroyed;
  };
  const insert = (visual: DocNode, entry: DocNode) => {
    // The reply can arrive after the writer changed views or another tab took over.
    const { document: last, editor: live } = open.current;
    const box = source.current;
    if (!mayWrite.current) throw new ApiError("not_writer", 0, "This essay is being edited in another tab.");
    if (!isOpen()) {
      throw new ApiError("moved", 0, "The view changed before the quote was added. Try again.");
    }
    if (last.mode === "visual") {
      live!
        .chain()
        .focus()
        .command(({ tr }) => {
          // Selected words stay. A quotation stands on its own, so it goes after a list, table, quotation or code block
          // and before the references.
          const { $to } = tr.selection;
          if ($to.depth === 1 && $to.parent.type.name === "paragraph") {
            tr.setSelection(TextSelection.create(tr.doc, $to.pos));
            return true;
          }
          let at = $to.depth ? $to.after(1) : $to.pos;
          tr.doc.forEach((node, offset) => {
            if (node.type.name === "footnoteDefinition") at = Math.min(at, offset);
          });
          tr.insert(at, tr.doc.type.schema.nodes.paragraph!.create());
          tr.setSelection(TextSelection.create(tr.doc, at + 1));
          return true;
        })
        .insertContent([visual, { type: "paragraph" }])
        .command(({ tr, state }) => {
          tr.insert(tr.doc.content.size, state.schema.nodeFromJSON(entry));
          return true;
        })
        .run();
      return;
    }
    const value = last.content;
    const at = quotationPoint(value, box!.selectionEnd);
    const quotation = `${at ? "\n\n" : ""}${toMarkdown({ type: "doc", content: [visual] })}\n`;
    const rest = `${quotation}${value.slice(at)}`.replace(/\n*$/, "");
    typeInto(at, value.length, `${rest}\n\n${toMarkdown({ type: "doc", content: [entry] })}`);
    box!.setSelectionRange(at + quotation.length, at + quotation.length);
  };
  const citeNow = async (quote: QuoteItem) => {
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
    // The list of Quotes was older than a merge, and so are the works shown here.
    if (citation.bookId !== (quote.book?.id ?? null)) refreshCitations();
    const { quote: block, entry } = citationBlocks(citation.text, citation.label, citation.source);
    for (let wait = 0; wait < 40 && !isOpen(); wait++) await new Promise((done) => setTimeout(done, 50));
    insert(block, entry);
  };
  /** One at a time, so two quick presses never choose the same reference name. */
  const cite = (quote: QuoteItem): Promise<void> => {
    const next = citing.current.then(() => citeNow(quote));
    citing.current = next.catch(() => {});
    return next;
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
    setReviewed({ doc: asDoc(current()), citations: citations.current });
    refreshCitations();
  };
  const dropQuote = (quote: QuoteItem) => {
    if (readOnly) return;
    setNotice(null);
    cite(quote).then(
      () => setNotice("Quote added."),
      (error) => setNotice(messageOf(error)),
    );
  };
  // What the word tools read and change. A place is used only while the same words are still there.
  const textAt = (start: number, end: number): string => {
    if (open.current.document.mode === "source") return open.current.document.content.slice(start, end);
    const size = editor?.state.doc.content.size ?? 0;
    return start <= end && end <= size ? editor!.state.doc.textBetween(start, end, "\n", LEAF) : "";
  };
  const isLetter = (text: string) => /[\p{L}\p{N}\p{M}]/u.test(text);
  /** The same words are there, and they have not become part of a longer one. */
  const isStill = ({ start, end, text }: TextPlace) =>
    cleanWord(textAt(start, end)) === cleanWord(text) &&
    !isLetter(textAt(start - 1, start)) &&
    !isLetter(textAt(end, end + 1));
  const essayText: EssayText = {
    view: document_.mode,
    selected: () => {
      const box = source.current;
      const isSource = open.current.document.mode === "source";
      if (isSource ? !box : !editor) return null;
      if (box?.hidden) {
        // The preview has no places in the Markdown, so a word from it can be looked up and not replaced.
        const seen = getSelection();
        const isHere = seen?.anchorNode?.parentElement?.closest(".essay-paper");
        const text = isHere ? cleanWord(seen!.toString()) : "";
        return text ? { start: -1, end: -1, text } : null;
      }
      // Places count positions in one paragraph, so a selection across several names no word.
      if (!isSource && !editor!.state.selection.$from.sameParent(editor!.state.selection.$to)) return null;
      let start = isSource ? box!.selectionStart : editor!.state.selection.from;
      let end = isSource ? box!.selectionEnd : editor!.state.selection.to;
      if (end - start > MAX_WORD) return { start, end, text: textAt(start, end) };
      // Spaces and punctuation around the word stay in the essay, and part of a word becomes all of it.
      while (start < end && !isLetter(textAt(start, start + 1))) start++;
      while (end > start && !isLetter(textAt(end - 1, end))) end--;
      while (isLetter(textAt(start - 1, start))) start--;
      while (isLetter(textAt(end, end + 1))) end++;
      return end > start ? { start, end, text: textAt(start, end) } : null;
    },
    passage: () => {
      const box = source.current;
      if (box?.hidden) {
        const seen = getSelection();
        const isHere = seen?.anchorNode?.parentElement?.closest(".essay-paper");
        return isHere ? asClaim(seen!.toString()) : "";
      }
      if (open.current.document.mode === "source") {
        return asClaim(box ? box.value.slice(box.selectionStart, box.selectionEnd) : "");
      }
      if (!editor) return "";
      const { doc, selection } = editor.state;
      const words = (from: number, to: number) => wordsOf(doc, from, to);
      // Selected table cells are several ranges, which only the editor knows.
      if (!(selection instanceof CellSelection)) {
        const shown = shownSelection(editor);
        if (shown) return asClaim(words(shown.from, shown.to));
      }
      return asClaim(selection.ranges.map(({ $from, $to }) => words($from.pos, $to.pos)).join("\n"));
    },
    paragraph: () => {
      const box = source.current;
      if (box?.hidden) return "";
      if (open.current.document.mode === "source") {
        if (!box) return "";
        const at = box.selectionStart;
        const end = box.value.indexOf("\n\n", at);
        return box.value.slice(at ? box.value.lastIndexOf("\n\n", at - 1) + 1 : 0, end < 0 ? undefined : end);
      }
      const block = editor?.state.selection.$from;
      return block?.parent.isTextblock ? wordsOf(block.doc, block.start(), block.end()) : "";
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
    ownWords: () => ownWords(asDoc(current())),
    show: (place) => {
      if (!isStill(place)) return false;
      if (open.current.document.mode === "source") {
        toWriting();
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
        typeInto(place.start, place.end, text);
        source.current?.setSelectionRange(place.start, end);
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
      const { src } = await attachImage(essay.id, file);
      if (mayWrite.current) return src;
      setNotice("The image wasn’t added, because this essay can’t be edited here right now.");
      return null;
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
    if (await saver.flush()) {
      if (wanted === "unlock") justUnlocked.current = true;
      return;
    }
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
      setNotice("The other tab has unsaved text. Go back to it to finish saving.");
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
    toText();
  };
  const download = async () => setNotice(await downloadEssay(open.current.title, current()));
  const downloadFile = async (format: "word" | "web") =>
    setNotice(await downloadAs(format, open.current.title, current()));
  /** Show the sidebar on one tab. Its first focusable place is where the writer arrives. */
  const openSidebar = async (next: SidebarTab, arrive?: string) => {
    setTab(next);
    try {
      if (focus) setFocusSidebar(true);
      else if (!essay.sidebarOpen) await setup({ sidebarOpen: true });
    } catch (error) {
      setNotice(messageOf(error));
      return;
    }
    focusSoon(arrive ?? '.essay-sidebar [role="tab"][aria-selected="true"]');
  };
  const challengeWriting = () => {
    // The words are read before the sidebar takes the focus. Each press asks about something else.
    setAsked(challenge(essayMaterial(essayText), MAX_CLAIM, asked));
    void openSidebar("challenge", ".essay-sidebar [data-question]");
  };
  const move = async (name: MoveName) => {
    setNotice(null);
    setMoveError(null);
    setLeaving(true);
    try {
      // The text is safe before the essay goes anywhere.
      if (!(await queue.current!.flush()))
        throw new ApiError("unsaved", 0, "Save your text first, then retry.");
      await moveEssay(essay.id, name);
      if (name === "trash") {
        leaveFor("essays:arrival", `${displayTitle(open.current.title)} ${MOVES[name].done}`);
        return router.push("/essays?tab=active");
      }
      setEssay((before) => ({ ...before, place: name === "archive" ? "archive" : "active" }));
      setNotice(`This essay ${MOVES[name].done}`);
    } catch (error) {
      setMoveError(messageOf(error));
    }
    setLeaving(false);
  };
  const isPreview = document_.mode === "source" && preview;
  const view = document_.mode === "visual" ? "visual" : isPreview ? "preview" : "markdown";
  /** Why this tab cannot change the text now, if it cannot. */
  const why = !writer
    ? "This essay is being edited in another tab."
    : closing
      ? closing
      : isReplaced
        ? "Opening the latest version."
        : isLeaving
          ? "Moving this essay…"
          : undefined;
  const options: MenuItem[] = [
    { label: "Download Markdown", icon: "download", onSelect: () => void download() },
    { label: "Download for Word", icon: "download", onSelect: () => void downloadFile("word") },
    { label: "Download to print", icon: "download", onSelect: () => void downloadFile("web") },
    {
      label: "Copy text",
      icon: "copy",
      onSelect: () => void copyEssay(open.current.title, current()).then(setNotice),
    },
    {
      label: "Save as outline",
      icon: "ordered",
      onSelect: () => setOutlining({ title: open.current.title, sections: headingsOf(asDoc(current())) }),
    },
    { label: "Properties", icon: "adjust", divided: true, onSelect: () => void openSidebar("essay") },
    ...([essay.place === "archive" ? "unarchive" : "archive", "trash"] as const).map((name) =>
      moveItem(name, () => setMoving(name)),
    ),
  ];

  // The sidebar sits under the header, and the caret and focus stay clear of both bars.
  const bars = useRef<HTMLDivElement>(null);
  const layout = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = bars.current;
    const root = document.documentElement;
    if (!element) return;
    const measure = () => {
      const stuck = getComputedStyle(element).position === "sticky";
      const height = stuck ? element.getBoundingClientRect().height : 0;
      covered = height + 16;
      layout.current?.style.setProperty("--essay-header", `${height}px`);
      // What scrolls into view below the bars stops clear of them. The bars' own controls never scroll the page.
      if (stuck) root.style.setProperty("--essay-bars", `${height + 8}px`);
      else root.style.removeProperty("--essay-bars");
    };
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    addEventListener("resize", measure, { passive: true });
    return () => {
      watch.disconnect();
      removeEventListener("resize", measure);
      root.style.removeProperty("--essay-bars");
      covered = 112;
    };
  }, []);

  return (
    <div ref={layout} className="essay-layout" data-sidebar={hasSidebar ? "" : undefined}>
      <div ref={bars} className="essay-bars">
        <div className="essay-header">
          {!focus && <BackLink home="/essays" iconOnly />}
          <h1 className="visually-hidden">{displayTitle(title)}</h1>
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
              changed("title");
            }}
          />
          {!focus && (
            <EssayPill
              worlds={worlds}
              isArtBusy={isArtBusy}
              unlocked={essay.unlocked}
              onOpen={() => void openSidebar("essay")}
            />
          )}
          <span className="save-status" data-state={shown}>
            <Icon name={shown === "failed" ? "warn" : shown === "saved" ? "check" : "info"} />
            {STATUS[shown]}
          </span>
          {/* Every autosave would be too much to hear. Announce only that a problem is over. */}
          <span className="visually-hidden" role="status">
            {recovered && !problem ? "Your text is saved." : ""}
          </span>
          <div className="row essay-actions">
            {!focus && (
              <Button
                kind="quiet"
                icon="library"
                iconOnly="Works in this essay"
                aria-disabled={readOnly}
                onClick={() => !readOnly && setPicking(true)}
              />
            )}
            {!focus && (
              <Button
                kind="quiet"
                icon="challenge"
                iconOnly="Challenge my thinking"
                onClick={challengeWriting}
              />
            )}
            <Button
              kind="quiet"
              className={focus ? "leave-focus" : undefined}
              icon={focus ? "close" : "focus"}
              iconOnly={focus ? "Leave focus" : "Focus"}
              onClick={() => {
                setFocusSidebar(false);
                setFocus(!focus);
              }}
            />
            {!focus && <HelpButton topic="writing" />}
            {!focus && <ActionMenu label="Essay options" items={options} />}
            {hasSidebar && (
              <Button
                className="narrow-only"
                onClick={() =>
                  document
                    .querySelector<HTMLElement>('.essay-sidebar [role="tab"][aria-selected="true"]')
                    ?.focus()
                }
              >
                Go to sidebar
              </Button>
            )}
            <Button
              kind="quiet"
              icon={hasSidebar ? "panel" : "panel-open"}
              iconOnly={hasSidebar ? "Hide sidebar" : "Show sidebar"}
              aria-expanded={hasSidebar}
              aria-controls={hasSidebar ? "essay-sidebar" : undefined}
              onClick={() => {
                if (focus) setFocusSidebar(!focusSidebar);
                else {
                  setup({ sidebarOpen: !essay.sidebarOpen }).catch((error) => setNotice(messageOf(error)));
                }
              }}
            />
          </div>
        </div>
        {readOnly
          ? document_.mode === "source" && <ReadingBar view={view} onView={choose} unavailable={why} />
          : (editor || document_.mode === "source") && (
              <EditorToolbar
                editor={document_.mode === "visual" ? editor : null}
                source={document_.mode === "source" ? { box: source, edit } : null}
                paused={isPreview}
                onAttach={attach}
              >
                <ViewSwitch view={view} onView={choose} />
              </EditorToolbar>
            )}
      </div>
      <div className="stack essay-main">
        {restored && status !== "saved" && (
          <Message tone="warn">We brought back text that wasn’t saved when you left.</Message>
        )}
        {overtaken.map((text, index) => (
          <Message key={index} tone="warn">
            <p>
              This essay was changed somewhere else, so you’re seeing the latest version. Your unsaved text is
              only in this tab. Copy it or discard it before you close the tab.
            </p>
            <div className="row">
              <Button onClick={() => void copyEssay(text.title, text.document).then(setNotice)}>
                Copy the unsaved text
              </Button>
              <Button onClick={() => void downloadEssay(text.title, text.document).then(setNotice)}>
                Download the unsaved text
              </Button>
              <DiscardButton
                dirty
                label="Discard it"
                onDiscard={() => {
                  discardOvertaken(essay.id, text);
                  setOvertaken(overtakenText(essay.id));
                  toText();
                }}
              >
                Your unsaved text will be lost. The latest version won’t change.
              </DiscardButton>
            </div>
          </Message>
        ))}
        {!writer && (
          <Message tone="warn">
            <p>You’re editing this essay in another tab, so it’s read-only here.</p>
            <div>
              <Button onClick={() => void takeOver()}>Edit here instead</Button>
            </div>
          </Message>
        )}
        {closing && <Message tone="warn">{closing}</Message>}
        {(notice || moveError) && (
          <div className="essay-notice">
            {moveError ? <Message tone="bad">{moveError}</Message> : <Message>{notice}</Message>}
            <Button
              kind="quiet"
              icon="close"
              iconOnly="Dismiss message"
              onClick={() => {
                setNotice(null);
                setMoveError(null);
              }}
            />
          </div>
        )}
        {essay.prompt && (
          <aside className="essay-prompt stack-tight" aria-label="Your prompt">
            <p className="serif prose">
              <strong className="essay-prompt-label">Prompt:</strong> {essay.prompt.text}
            </p>
            {essay.prompt.quote && (
              <p className="small">
                About{" "}
                <Link href={`/notes/${essay.prompt.quote.noteId}`}>
                  <q dir="auto">{essay.prompt.quote.text.slice(0, 120)}</q>
                </Link>
              </p>
            )}
          </aside>
        )}
        {essay.outline && (
          <aside className="essay-prompt" aria-label="Your outline">
            <details>
              <summary>
                <strong>Outline:</strong> <span className="clamp">{essay.outline.name}</span>
              </summary>
              <OutlinePreview sections={essay.outline.sections} label={`Hints for ${essay.outline.name}`} />
            </details>
          </aside>
        )}
        <section className="panel essay-paper" aria-label="Essay">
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
            <>
              {isPreview && <VisualEditor content={asDoc(document_)} readOnly preview />}
              <textarea
                ref={source}
                hidden={isPreview}
                onKeyDown={onSourceKey}
                className="essay-source"
                aria-label="Essay text in Markdown"
                dir="auto"
                spellCheck
                value={document_.content}
                readOnly={readOnly}
                onDragOver={(event) => isQuoteDrag(event.dataTransfer) && event.preventDefault()}
                onDrop={(event) => {
                  const quote = droppedQuote(event.dataTransfer);
                  if (!quote) return;
                  event.preventDefault();
                  const box = event.currentTarget;
                  const at = document.caretPositionFromPoint?.(event.clientX, event.clientY);
                  if (at?.offsetNode === box) box.setSelectionRange(at.offset, at.offset);
                  dropQuote(quote);
                }}
                onChange={(event) => {
                  show({ v: 1, mode: "source", content: event.target.value });
                  changed();
                }}
              />
            </>
          )}
          <p className="small quiet essay-count">
            {words} {words === 1 ? "word" : "words"}
          </p>
        </section>
        {problem && (
          <div className="save-problem">
            <Message tone="bad">
              <p>{problem} Your text is still in this tab.</p>
              <div className="row">
                <Button onClick={() => void retry()}>Try again</Button>
                <Button onClick={() => void copyEssay(open.current.title, current()).then(setNotice)}>
                  Copy this text
                </Button>
                <Button onClick={() => void download()}>Download this text</Button>
              </div>
            </Message>
          </div>
        )}
      </div>
      {hasSidebar && (
        <EssaySidebar
          essay={{ ...essay, books }}
          wordCount={words}
          citations={checked}
          readOnly={readOnly}
          text={essayText}
          onCite={cite}
          tab={tab}
          onTab={setTab}
          reflecting={reflecting}
          onReflect={setReflecting}
          asked={asked}
          onAsk={setAsked}
          findLoose={findLoose}
          linked={linked}
          onLinked={() => setLinked((count) => count + 1)}
          onRelink={relink}
          onChange={setup}
          onTags={(tags) => setEssay((before) => ({ ...before, tags }))}
          savedWorks={savedWorks}
          onAction={act}
          worlds={worlds}
          isArtBusy={isArtBusy}
          onLate={setNotice}
        />
      )}
      <EssayBooks
        essayId={essay.id}
        books={books}
        open={isPicking}
        onClose={() => setPicking(false)}
        onChange={(next) => {
          setEssay((before) => ({ ...before, books: next }));
          refreshCitations();
        }}
        onProblem={setNotice}
      />
      <MoveQuestion
        essay={moving && { title }}
        name={moving ?? "trash"}
        onClose={() => setMoving(null)}
        onConfirm={() => {
          if (moving) void move(moving);
        }}
      />
      <SaveOutline
        sections={outlining?.sections ?? null}
        title={outlining?.title ?? ""}
        onClose={() => setOutlining(null)}
        onSaved={(name) => {
          setOutlining(null);
          setNotice(
            `Saved the outline “${name}”. You’ll find it under Type or outline when you start an essay.`,
          );
        }}
      />
      <p className="small essay-back">
        <Link href="/essays?tab=active">All essays</Link>
      </p>
    </div>
  );
}

/** Text without the marks that stand for images and footnotes. */
const wordsOf = (node: DocumentNode, from: number, to: number) =>
  node.textBetween(from, to, "\n", (leaf) => (leaf.type.name === "hardBreak" ? "\n" : ""));

/**
 * What the page shows as selected when the editor has not heard of it. Browsers report a selection a moment later, so a
 * quick press can come first.
 */
function shownSelection({ view }: Editor): { from: number; to: number } | null {
  const { anchorNode, anchorOffset, focusNode, focusOffset, isCollapsed } = getSelection() ?? {};
  if (isCollapsed === undefined || !anchorNode || !focusNode) return null;
  if (!view.dom.contains(anchorNode) || !view.dom.contains(focusNode)) return null;
  const ends = [view.posAtDOM(anchorNode, anchorOffset!), view.posAtDOM(focusNode, focusOffset!)];
  return { from: Math.min(...ends), to: Math.max(...ends) };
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
  onDropQuote?: (quote: QuoteItem) => void;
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
      // Keep the caret clear of the header and toolbar that stay at the top. Read each time, as they wrap.
      scrollThreshold: {
        get top() {
          return covered;
        },
        right: 0,
        bottom: 96,
        left: 0,
      },
      scrollMargin: {
        get top() {
          return covered + 16;
        },
        right: 5,
        bottom: 112,
        left: 5,
      },
      transformPastedHTML: cleanPaste,
      handlePaste: (_, event) => attachFiles(event.clipboardData?.files),
      handleDrop: (view, event) => {
        const { dataTransfer, clientX, clientY } = event as DragEvent;
        const quote = droppedQuote(dataTransfer);
        if (!quote) return attachFiles(dataTransfer?.files);
        event.preventDefault();
        const at = view.posAtCoords({ left: clientX, top: clientY });
        if (at) {
          const { tr } = view.state;
          view.dispatch(tr.setSelection(Selection.near(tr.doc.resolve(at.pos))));
        }
        handlers.current.onDropQuote?.(quote);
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
  return <EditorContent editor={editor} />;
}
