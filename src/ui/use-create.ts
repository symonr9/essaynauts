"use client";

import { useState } from "react";
import { api } from "./api";
import { hasDraft } from "./use-draft";

/** Attempts whose reply never came, for each form that keeps its text after closing. */
const kept = new Map<string, Map<string, string>>();

function attemptsFor(draftKey?: string): Map<string, string> {
  const earlier = draftKey && hasDraft(draftKey) ? kept.get(draftKey) : undefined;
  const attempts = earlier ?? new Map<string, string>();
  if (draftKey) kept.set(draftKey, attempts);
  return attempts;
}

/**
 * Create a record from one form. If the reply is lost, asking again for exactly the same thing returns the first
 * record. A changed form makes a new one, so no words are dropped. A form that keeps its text with `useDraft` passes
 * the same key here, so the attempt lasts as long as the text. Any other form forgets it on closing, so a later visit
 * never opens an older record as a new one.
 */
export function useCreate(draftKey?: string) {
  const [unanswered] = useState(() => attemptsFor(draftKey));
  return async <T>(path: string, body: Record<string, unknown>): Promise<T> => {
    const asked = `${path} ${JSON.stringify(body)}`;
    const id = unanswered.get(asked) ?? crypto.randomUUID();
    unanswered.set(asked, id);
    const made = await api<T>("POST", path, { ...body, id });
    unanswered.delete(asked);
    return made;
  };
}
