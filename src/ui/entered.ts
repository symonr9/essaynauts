"use client";

import { createContext, useContext, useEffect, useId } from "react";

/** What a form tells the dialog around it. */
export interface Entered {
  /**
   * Something here would be lost. A function is asked when the reader closes the dialog. Without this, the dialog
   * notices by itself what is typed or chosen in a field.
   */
  dirty?: boolean | (() => boolean);
  /** Forget it, for a form that would bring it back later. */
  discard?: () => void;
  /** Work is under way, so the dialog stays. */
  busy?: boolean;
}

interface SurroundingValue {
  /** Each form speaks for itself, under a key of its own. */
  report: (form: string, entered: Entered | null) => void;
  /** An item's window holds several forms that save on their own, and every draft in it counts. */
  isItem: boolean;
}
export const Surrounding = createContext<SurroundingValue | null>(null);

function useReport(report: SurroundingValue["report"] | undefined, entered: Entered) {
  const form = useId();
  useEffect(() => report?.(form, entered));
  useEffect(() => () => report?.(form, null), [report, form]);
}

/**
 * Say what the reader entered in the dialog around this form, so that it asks before it closes. Without this, a dialog
 * asks once anything in it was typed or chosen in a field. Use it for a draft, for what a button changes, for what is
 * saved at once and while a save runs.
 */
export const useEntered = (entered: Entered): void => useReport(useContext(Surrounding)?.report, entered);

/** Tell an item's window about a draft in it. */
export function useDraftEntered(entered: Entered): void {
  const around = useContext(Surrounding);
  useReport(around?.isItem ? around.report : undefined, entered);
}
