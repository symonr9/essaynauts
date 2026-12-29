"use client";

import { type ReactNode, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

const never = () => () => {};

/** Put a dialog at the end of the page, so that it still shows when the part that opened it is hidden. */
export function OnPage({ children }: { children: ReactNode }) {
  const body = useSyncExternalStore(
    never,
    () => document.body,
    () => null,
  );
  return body && createPortal(children, body);
}

/** Return focus to a heading when the control that the reader pressed is gone. */
export function keepFocus(id: string) {
  requestAnimationFrame(() => {
    if (document.activeElement === document.body || !document.activeElement)
      document.getElementById(id)?.focus({ preventScroll: true });
  });
}
