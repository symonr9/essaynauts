"use client";

import { useSyncExternalStore } from "react";

/**
 * The pages opened in this tab, oldest first, so a Back button can say where it leads. Only addresses are kept, and an
 * address never holds the reader's words.
 */
const KEY = "essaynauts-trail";
const LONGEST = 40;
/** Pages passed through once. Nobody means to go back to an empty form they already saved. */
const isPassing = (path: string) => /^\/(open|welcome)$|\/new$/.test(path);

let trail: string[] | null = null;
const listeners = new Set<() => void>();

function read(): string[] {
  if (trail) return trail;
  try {
    const kept: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
    trail = Array.isArray(kept) ? kept.filter((path) => typeof path === "string") : [];
  } catch {
    trail = [];
  }
  return trail;
}

/** The trail once this page is open. Opening the page before last is going back. */
export function follow(pages: readonly string[], path: string): string[] {
  if (pages.at(-1) === path) return [...pages];
  const before = pages.at(-1) !== undefined && isPassing(pages.at(-1)!) ? pages.slice(0, -1) : pages;
  if (before.at(-1) === path) return [...before];
  if (before.at(-2) === path) return before.slice(0, -1);
  return [...before, path].slice(-LONGEST);
}

export function visit(path: string): void {
  trail = follow(read(), path);
  try {
    sessionStorage.setItem(KEY, JSON.stringify(trail));
  } catch {
    // Back then leads to the list this page belongs to.
  }
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The page the reader came from, if they came from one in this tab. */
export const usePrevious = (path: string): string | null =>
  useSyncExternalStore(
    subscribe,
    () => follow(read(), path).at(-2) ?? null,
    () => null,
  );

const PLACES: [RegExp, string][] = [
  [/^\/$/, "Home"],
  [/^\/library$/, "Library"],
  [/^\/library\/discoveries$/, "Discoveries"],
  [/^\/library\/import$/, "your import"],
  [/^\/library\/[^/]+$/, "the work"],
  [/^\/notes$/, "Notes"],
  [/^\/notes\/[^/]+$/, "the Note"],
  [/^\/subjects\/[^/]+$/, "the subject"],
  [/^\/essays$/, "Essays"],
  [/^\/essays\/[^/]+$/, "the essay"],
  [/^\/journal$/, "Field Journal"],
  [/^\/journal\/[^/]+$/, "the discovery"],
  [/^\/search$/, "Search"],
  [/^\/settings$/, "Settings"],
  [/^\/example$/, "the example"],
];
export const placeName = (path: string): string | null =>
  PLACES.find(([address]) => address.test(path))?.[1] ?? null;
