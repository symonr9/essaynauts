import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, messageOf } from "@/ui/api";
import { draftsUnder, forgetDraft } from "@/ui/use-draft";
import { settingsKey } from "../shared/read";
import type { Review } from "../shared/review";

export interface Refusal {
  message: string;
  /** How many of the chosen Notes can take the change. */
  others: number;
  examples: { position: number; title: string; reason: string }[];
  again: () => void;
}

/**
 * Where the text typed for one Note is kept. The settings are part of it, because reading the files another way gives
 * Notes other places.
 */
export const draftKey = (review: Review, position: number | "") =>
  `note-import:${review.id}:${settingsKey(review)}:${position}`;
/** Places of the Notes with text that is not saved. */
export const unsavedIn = (review: Review) =>
  draftsUnder(draftKey(review, ""))
    .map(Number)
    .sort((a, b) => a - b);

/** Let go of text that no Note of this import can show any more. */
function forgetLost(next: Review) {
  const start = `note-import:${next.id}:`;
  const isOpen = next.state === "preview" || next.state === "applying";
  for (const rest of draftsUnder(start)) {
    if (!isOpen || !`${start}${rest}`.startsWith(draftKey(next, ""))) forgetDraft(`${start}${rest}`);
  }
}

/** Let go of text from imports that ended or were replaced in another tab. */
export function forgetOthers(id: string | undefined) {
  for (const rest of draftsUnder("note-import:")) {
    if (rest !== "paste" && !(id && rest.startsWith(`${id}:`))) forgetDraft(`note-import:${rest}`);
  }
}

export interface Actions {
  review: Review;
  busy: boolean;
  error: string | null;
  /** What the last change did, to announce it. */
  done: string | null;
  say: (done: string | null) => void;
  /** Send one change. Resolves to true once it is stored. */
  send: (action: string, body: object, done: string, method?: "POST" | "PATCH") => Promise<boolean>;
  fail: (reason: unknown) => Promise<void>;
  accept: (review: Review) => void;
}

/** One change at a time, each made from the review that the one before it left. */
export function useReview(review: Review, onChange: (review: Review) => void): Actions {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, say] = useState<string | null>(null);
  const latest = useRef(review);
  const running = useRef(false);
  useEffect(() => {
    latest.current = review;
  }, [review]);
  const accept = useCallback(
    (next: Review) => {
      latest.current = next;
      forgetLost(next);
      onChange(next);
    },
    [onChange],
  );
  const fail = async (reason: unknown) => {
    setError(messageOf(reason));
    if (reason instanceof ApiError && ["stale_import", "import_over"].includes(reason.code)) {
      await api<Review>("GET", `/note-imports/${latest.current.id}`).then(accept, () => {});
    }
  };
  const send: Actions["send"] = async (action, body, text, method = "POST") => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setError(null);
    say(null);
    try {
      const { id, generation } = latest.current;
      accept(await api<Review>(method, `/note-imports/${id}/${action}`, { generation, ...body }));
      say(text);
      return true;
    } catch (reason) {
      // Only the caller knows what to offer after these two.
      if (reason instanceof ApiError && ["cannot_change", "would_reset"].includes(reason.code)) throw reason;
      await fail(reason);
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { review, busy, error, done, say, send, fail, accept };
}
