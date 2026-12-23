"use client";

import { createContext, type MouseEvent, useContext, useMemo } from "react";

/** What a modal can show: one Flora or Fauna, or the planet of one work. */
export type Shown = { specimen: string } | { world: string };

/** Set on a page that shows discoveries in a modal. Without it, their links lead to their own pages. */
export const OpenDiscovery = createContext<((shown: Shown) => void) | null>(null);

/** A click handler for a link to a Flora or Fauna, when the page shows discoveries in a modal. */
export const useOpensDiscovery = (id: string) => useOpens({ specimen: id }, id);

/** A click handler for a link to a work's planet, when the page shows discoveries in a modal. */
export const useOpensWorld = (bookId: string) => useOpens({ world: bookId }, bookId);

function useOpens(shown: Shown, key: string) {
  const open = useContext(OpenDiscovery);
  return useMemo(
    () =>
      open
        ? (event: MouseEvent<HTMLAnchorElement>) => {
            // A new tab or window is still the reader's choice.
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
              return;
            event.preventDefault();
            open(shown);
          }
        : undefined,
    // The key names the same thing as the shown value, which is new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, key],
  );
}
