"use client";

import { useState } from "react";
import { api } from "./api";

/**
 * Create a record from one form. If the reply is lost, asking again for exactly the same thing returns the first
 * record. A changed form makes a new one, so no words are dropped. Leaving the form forgets the attempt, so a later
 * visit never opens an older record as a new one.
 */
export function useCreate() {
  const [unanswered] = useState(() => new Map<string, string>());
  return async <T>(path: string, body: Record<string, unknown>): Promise<T> => {
    const asked = `${path} ${JSON.stringify(body)}`;
    const id = unanswered.get(asked) ?? crypto.randomUUID();
    unanswered.set(asked, id);
    const made = await api<T>("POST", path, { ...body, id });
    unanswered.delete(asked);
    return made;
  };
}
