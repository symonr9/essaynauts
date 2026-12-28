"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { apiBeacon } from "./api";
import { useDraftEntered } from "./entered";

/** What the reader changed, and the saved value each change began from. */
interface Edits {
  changed: Record<string, unknown>;
  began: Record<string, unknown>;
}

/** Form text that is not saved yet. It stays while this tab is open, even after leaving the page. */
const drafts = new Map<string, Edits>();
const TAB = globalThis.crypto?.randomUUID?.() ?? "unnamed-tab";
const REPORT_MS = 20_000;
let timer: ReturnType<typeof setInterval> | undefined;

const warn = (event: BeforeUnloadEvent) => event.preventDefault();
const report = (dirty: boolean) => apiBeacon("/unsaved", { tab: TAB, dirty });
const leave = () => report(false);
const back = (event: PageTransitionEvent) => {
  if (event.persisted) report(true);
};

const readers = new Set<() => void>();

/** Warn before the tab closes and let Quit know, but only while some form holds unsaved text. */
function watch() {
  for (const read of readers) read();
  const dirty = drafts.size > 0;
  if (dirty === (timer !== undefined)) return;
  report(dirty);
  if (dirty) {
    timer = setInterval(() => report(true), REPORT_MS);
    window.addEventListener("beforeunload", warn);
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", back);
  } else {
    clearInterval(timer);
    timer = undefined;
    window.removeEventListener("beforeunload", warn);
    window.removeEventListener("pagehide", leave);
    window.removeEventListener("pageshow", back);
  }
}

/** Some earlier text for this form is waiting in the tab. */
export const hasDraft = (key: string) => drafts.has(key);

const onDrafts = (read: () => void) => {
  readers.add(read);
  return () => void readers.delete(read);
};

/** The same, for a label that must follow the draft while it comes and goes. */
export const useHasDraft = (key: string) =>
  useSyncExternalStore(
    onDrafts,
    () => drafts.has(key),
    () => false,
  );

/** The rest of each waiting draft's key after this start, such as the IDs behind "reflection:new:essay:". */
export const draftsUnder = (start: string): string[] =>
  [...drafts.keys()].filter((key) => key.startsWith(start)).map((key) => key.slice(start.length));

/** Let go of text whose record was deleted, because no screen can show it again. */
export function forgetDraft(key: string): void {
  drafts.delete(key);
  watch();
}

const NONE: Edits = { changed: {}, began: {} };
const pick = (values: Record<string, unknown>, names: string[]) =>
  Object.fromEntries(names.filter((name) => name in values).map((name) => [name, values[name]]));

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export interface Draft<T> {
  value: T;
  /** Give a function when the change depends on other values, which may be newer than the ones on screen. */
  set: (change: Partial<T> | ((now: T) => Partial<T>)) => void;
  /** Something here differs from what is saved. */
  dirty: boolean;
  /** This text was typed on an earlier visit. */
  restored: boolean;
  /** A field the reader changed here was also changed somewhere else since. */
  outdated: boolean;
  /** Forget the changes. After a save, pass what was sent so that anything typed meanwhile stays. */
  clear: (sent?: T) => void;
}

/**
 * Form values that survive leaving the page. Only changed fields are kept, so a newer saved value shows in every
 * field the reader left alone. Give each form its own key, such as "note:ID".
 */
export function useDraft<T extends object>(key: string, saved: T): Draft<T> {
  const [restored, setRestored] = useState(() => drafts.has(key));
  const [edits, setEdits] = useState<Edits>(() => drafts.get(key) ?? NONE);
  const stored = saved as Record<string, unknown>;
  const changed = Object.keys(edits.changed).filter((name) => !same(edits.changed[name], stored[name]));
  const dirty = changed.length > 0;
  useEffect(() => {
    if (dirty) drafts.set(key, edits);
    else drafts.delete(key);
    watch();
  }, [key, edits, dirty]);
  useDraftEntered({
    dirty,
    discard: () => {
      drafts.delete(key);
      watch();
      setEdits(NONE);
    },
  });
  return {
    value: { ...saved, ...edits.changed },
    set: (next) =>
      setEdits(({ changed: before, began }) => {
        const change = typeof next === "function" ? next({ ...saved, ...before }) : next;
        const start = Object.fromEntries(Object.keys(change).map((name) => [name, stored[name]]));
        const after = { changed: { ...before, ...change }, began: { ...start, ...began } };
        // A field typed back to its saved value is not a change any more.
        const left = Object.keys(after.changed).filter((name) => !same(after.changed[name], stored[name]));
        return { changed: pick(after.changed, left), began: pick(after.began, left) };
      }),
    dirty,
    restored: restored && dirty,
    outdated: changed.some((name) => name in edits.began && !same(edits.began[name], stored[name])),
    clear: (sent) => {
      const held = drafts.get(key)?.changed ?? {};
      const typed = sent as Record<string, unknown> | undefined;
      // A field typed back to the value it had before this save is not held, but it differs from what was sent.
      const now: Record<string, unknown> = { ...stored, ...held };
      const left = typed ? Object.keys(typed).filter((name) => !same(now[name], typed[name])) : [];
      const next = { changed: pick(now, left), began: {} };
      if (left.length) drafts.set(key, next);
      else drafts.delete(key);
      watch();
      setRestored(false);
      setEdits(next);
    },
  };
}
