"use client";

import { createContext, useContext } from "react";

export interface WindowValue {
  /** The path of the page under the window. */
  under: string;
  /** Leave the window and go back to the page under it. */
  close: () => void;
  /** Another item was open in the window before this one. */
  hasBefore: boolean;
}
export const WindowContext = createContext<WindowValue | null>(null);

/** The window this is in, or null on a page of its own. */
export const useWindow = () => useContext(WindowContext);
