"use client";

import { useState } from "react";

/** List filters and pages, kept while this tab is open. They may hold private words, so they stay out of addresses. */
const kept = new Map<string, unknown>();

/** Leave something for a page the reader is about to see. */
export const leaveFor = (key: string, value: unknown) => void kept.set(key, value);

/** What was kept under this name, for something that only reads it. */
export const keptAt = <T>(key: string) => kept.get(key) as T | undefined;

/** State that is still there when the reader comes back to a list. */
export function useKept<T>(key: string, initial: T): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => (kept.has(key) ? (kept.get(key) as T) : initial));
  return [
    value,
    (next) => {
      kept.set(key, next);
      setValue(next);
    },
  ];
}
