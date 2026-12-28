"use client";

import { createContext, type MouseEvent, useCallback, useContext } from "react";

/** Set on a page that shows the planet of a work in a modal. Without it, a link to one leads to the work. */
export const OpenWorld = createContext<((bookId: string) => void) | null>(null);

/** A click handler for a link to a work's planet, when the page shows planets in a modal. */
export function useOpensWorld(bookId: string) {
  const open = useContext(OpenWorld);
  const press = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      // A new tab or window is still the reader's choice.
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      open?.(bookId);
    },
    [open, bookId],
  );
  return open ? press : undefined;
}
