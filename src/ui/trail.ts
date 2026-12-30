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

/** The trail as it was when a window opened. The page under it goes on from there once the window has closed. */
let beneath: string[] | null = null;

/** The trail after this page or window opens, and the one to return to while a window is open. */
export function step(
  now: { trail: readonly string[]; beneath: readonly string[] | null },
  path: string,
  /** The page under the window, or null for a page of its own. */
  under: string | null,
): { trail: string[]; beneath: string[] | null } {
  if (under !== null) {
    // Back from another page can lead to a window, and then the trail goes past the page under it.
    const back = now.trail.slice(0, now.trail.lastIndexOf(under) + 1);
    return { trail: follow(now.trail, path), beneath: [...(now.beneath ?? back)] };
  }
  if (now.beneath?.at(-1) === path) return { trail: [...now.beneath], beneath: null };
  return { trail: follow(now.trail, path), beneath: null };
}

export function visit(path: string, under: string | null = null): void {
  ({ trail, beneath } = step({ trail: read(), beneath }, path, under));
  try {
    sessionStorage.setItem(KEY, JSON.stringify(trail));
  } catch {
    // Back then leads to the list this page belongs to.
  }
  for (const listener of listeners) listener();
}

/** Another page takes the place of the last one, so nobody goes back to it. */
export function passOver(): void {
  trail = read().slice(0, -1);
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
  [/^\/library\/[^/]+$/, "your library entry"],
  [/^\/notes$/, "Notes"],
  [/^\/notes\/[^/]+$/, "the note"],
  [/^\/import\/notes$/, "your import"],
  [/^\/essays$/, "Essays"],
  [/^\/essays\/[^/]+$/, "the essay"],
  [/^\/planets$/, "Planets"],
  [/^\/planets\/[^/]+$/, "the planet"],
  [/^\/journal$/, "Field Journal"],
  [/^\/journal\/[^/]+$/, "the discovery"],
  [/^\/search$/, "Search"],
  [/^\/settings$/, "Settings"],
  [/^\/example$/, "the example"],
];
export const placeName = (path: string): string | null =>
  PLACES.find(([address]) => address.test(path))?.[1] ?? null;
