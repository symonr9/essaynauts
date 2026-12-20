"use client";

import { useEffect, useState } from "react";
import { apiBeacon } from "./api";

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

/** Warn before the tab closes and let Quit know, but only while some form holds unsaved text. */
function watch() {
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

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export interface Draft<T> {
  value: T;
  set: (change: Partial<T>) => void;
  /** Something here differs from what is saved. */
  dirty: boolean;
  /** This text was typed on an earlier visit. */
  restored: boolean;
  /** A field the reader changed here was also changed somewhere else since. */
  outdated: boolean;
  /** Forget the changes after saving them, or when the reader discards them. */
  clear: () => void;
}

/**
 * Form values that survive leaving the page. Only changed fields are kept, so a newer saved value shows in every
 * field the reader left alone. Give each form its own key, such as "note:ID".
 */
export function useDraft<T extends object>(key: string, saved: T): Draft<T> {
  const [restored, setRestored] = useState(() => drafts.has(key));
  const [edits, setEdits] = useState<Edits>(() => drafts.get(key) ?? { changed: {}, began: {} });
  const stored = saved as Record<string, unknown>;
  const changed = Object.keys(edits.changed).filter((name) => !same(edits.changed[name], stored[name]));
  const dirty = changed.length > 0;
  useEffect(() => {
    if (dirty) drafts.set(key, edits);
    else drafts.delete(key);
    watch();
  }, [key, edits, dirty]);
  return {
    value: { ...saved, ...edits.changed },
    set: (change) =>
      setEdits(({ changed: before, began }) => {
        const start = Object.fromEntries(Object.keys(change).map((name) => [name, stored[name]]));
        return { changed: { ...before, ...change }, began: { ...start, ...began } };
      }),
    dirty,
    restored: restored && dirty,
    outdated: changed.some((name) => !same(edits.began[name], stored[name])),
    clear: () => {
      drafts.delete(key);
      watch();
      setRestored(false);
      setEdits({ changed: {}, began: {} });
    },
  };
}
