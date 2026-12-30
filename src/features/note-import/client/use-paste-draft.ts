"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiError, messageOf } from "@/ui/api";
import { type Draft, forgetDraft, useDraft } from "@/ui/use-draft";
import { type Resource, useResource } from "@/ui/use-resource";
import { NO_DRAFT, type PasteDraft, type SavedDraft } from "../shared/draft";

const PATH = "/note-import/draft";
const KEY = "note-import";
const SAVE_MS = 700;
/** The last save, also when the page that began it is gone. */
let saving: Promise<unknown> = Promise.resolve();
let left = 0;
/** Hold the box back until this is over, because it ends in a save. */
export function holdDraft<T>(work: Promise<T>): Promise<T> {
  left++;
  const done = work.finally(() => left--);
  saving = Promise.allSettled([saving, done]);
  return done;
}

/** The revision that this tab has seen last. Unsaved changes began from it, also when their page was left since. */
let seen: number | null = null;

const put = (base: number, { text, book, sources, isEdited, asked }: PasteDraft) =>
  api<{ revision: number }>("PUT", PATH, {
    base,
    text,
    book: book && { id: book.id, title: book.title, author: book.author, medium: book.medium },
    sources,
    isEdited,
    asked: sources && asked,
  });

/** Save something after its page is gone. When the box was changed since, that stays. */
export async function saveLater(base: number, value: PasteDraft): Promise<void> {
  const { revision } = await put(base, value);
  if (seen === base) seen = revision;
}

export interface PasteBox extends Draft<PasteDraft> {
  stored: Resource<SavedDraft>;
  /** Why the last change is not saved. */
  problem: string | null;
  /** Another tab changed the box since. The reader chooses which one to keep. */
  isMoved: boolean;
  /** Save what is unsaved. False when that did not work. */
  flush: () => Promise<boolean>;
  /** Save a change at once. */
  save: (change: Partial<PasteDraft>) => Promise<boolean>;
  /** The revision of what is saved. */
  revision: () => number;
  /** Another tab changed it, as an answer from elsewhere said. */
  moved: () => void;
  /** Write over what the other tab saved. */
  keepMine: () => Promise<void>;
  /** The words are in an import now, or the other tab's are wanted. Start again from what is saved. */
  readAgain: () => Promise<void>;
}

/** The box of the Import notes page. What is typed is saved a moment later, so it can go on another day. */
export function usePasteDraft(): PasteBox {
  // A save from the last visit can still be under way, and reading before it ends would show older words.
  const [isReady, setIsReady] = useState(left === 0);
  useEffect(() => {
    if (!isReady) void saving.then(() => setIsReady(true));
  }, [isReady]);
  const stored = useResource<SavedDraft>(isReady ? PATH : null, { still: true });
  const { revision, ...saved } = stored.data ?? { ...NO_DRAFT, revision: 0 };
  const draft = useDraft<PasteDraft>(KEY, saved);
  const [problem, setProblem] = useState<string | null>(null);
  const [isMoved, setIsMoved] = useState(false);
  const waiting = useRef<PasteDraft | null>(null);
  const save = async (value: PasteDraft): Promise<boolean> => {
    try {
      const next = await put(seen ?? 0, value);
      seen = next.revision;
      if (waiting.current === value) waiting.current = null;
      stored.set({ ...value, revision: next.revision });
      draft.clear(value);
      setProblem(null);
      return true;
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === "draft_moved") setIsMoved(true);
      setProblem(messageOf(reason));
      return false;
    }
  };
  const running = useRef<Promise<boolean> | null>(null);
  const flush = async (): Promise<boolean> => {
    while (running.current) await running.current;
    if (!waiting.current) return true;
    // Until the box is read, nothing can be saved over it.
    if (!stored.data) return false;
    const run = holdDraft(save(waiting.current));
    running.current = run;
    void run.finally(() => (running.current = null));
    return run;
  };
  const latest = useRef(flush);
  useEffect(() => {
    latest.current = flush;
  });
  const { dirty, value } = draft;
  const now = JSON.stringify(dirty ? value : null);
  const isLoaded = stored.data !== undefined;
  const isUnsaved = useRef(dirty);
  useEffect(() => {
    isUnsaved.current = dirty;
  }, [dirty]);
  useEffect(() => {
    if (!isLoaded || revision === seen) return;
    // What was typed here before belongs to an older box. The reader chooses, also after leaving and coming back.
    if (seen !== null && isUnsaved.current) setIsMoved(true);
    else seen = revision;
  }, [isLoaded, revision]);
  useEffect(() => {
    waiting.current = now === "null" ? null : (JSON.parse(now) as PasteDraft);
    if (!waiting.current || !isLoaded || isMoved) return;
    const timer = setTimeout(() => void latest.current(), SAVE_MS);
    return () => clearTimeout(timer);
  }, [now, isLoaded, isMoved]);
  // Leaving by a link does not wait for the timer.
  useEffect(() => () => void latest.current(), []);
  return {
    ...draft,
    stored,
    problem,
    isMoved,
    flush,
    save: async (change) => {
      while (running.current) await running.current;
      waiting.current = { ...value, ...change };
      const isSaved = await flush();
      // Nothing was typed meanwhile. What the box held before is not wanted.
      if (isSaved) draft.clear();
      // This was not typed here, so it must not be saved later either.
      else if (!stored.data) waiting.current = null;
      return isSaved;
    },
    revision: () => seen ?? 0,
    moved: () => setIsMoved(true),
    keepMine: async () => {
      try {
        seen = (await api<SavedDraft>("GET", PATH)).revision;
        setIsMoved(false);
        waiting.current ??= value;
        await flush();
      } catch (reason) {
        setProblem(messageOf(reason));
      }
    },
    readAgain: async () => {
      waiting.current = null;
      forgetDraft(KEY);
      draft.clear();
      setIsMoved(false);
      setProblem(null);
      await stored.reload();
    },
  };
}
