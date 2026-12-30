"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, messageOf } from "@/ui/api";
import { Button, Message } from "@/ui/controls";
import { forgetDraft, hasDraft, useDraft } from "@/ui/use-draft";
import type { AddInput, OpenedReview, Proposal } from "../shared/import";
import { applyAnswers, type Habits, habitsOf } from "../shared/questions";
import { Questions } from "./questions";
import { ReviewNotes } from "./review-notes";

/** Only the tab that opened a review last may change it. */
const EDITOR = globalThis.crypto?.randomUUID?.() ?? "";
const SAVE_MS = 700;
const draftKey = (id: string) => `note-review:${id}`;

export interface Review extends OpenedReview {
  id: string;
  /** Grows each time it is opened, because its Notes may be others then. */
  turn: number;
  /** Changes made here could not be saved, and another tab had the review since. They are gone. */
  isLost: boolean;
}
let turns = 0;
/** The save that is under way for each review. It goes on when the page that began it is gone. */
const saving = new Map<string, Promise<boolean>>();
/** Reviews with changes that were refused, maybe after the page was left. The reader hears of it on return. */
const refused = new Set<string>();
export async function openReview(id: string): Promise<Review> {
  await saving.get(id);
  const opened = await api<OpenedReview>("POST", `/note-import/sources/${id}/open`, { editor: EDITOR });
  // Changes that are left here began from an older review and would replace what the other tab did.
  const isOld = !opened.isSameTab && hasDraft(draftKey(id));
  if (isOld) forgetReview(id);
  const isLost = refused.delete(id) || isOld;
  return { ...opened, id, turn: ++turns, isLost };
}
/** Its changes that never reached the server go with it. */
export const forgetReview = (id: string) => forgetDraft(draftKey(id));

interface SavedProps {
  review: Review;
  /** Which one of several sources this is, such as "Source 2 of 9". Null for a paste of its own. */
  place: string | null;
  hasNext: boolean;
  onSaved: (proposal: Proposal) => void;
  /** Read it again, after another tab had it. */
  onReopen: () => void;
  onLeave: () => void;
  /** The slides are over, and the button that ended them is gone. */
  onAsked: () => void;
  /** Drop it and go back to the text. Null when that would lose something. */
  onText: (() => void) | null;
  onAdd: (input: AddInput) => Promise<void>;
}

/** A review whose changes are saved a moment after they are made, so it can go on another day. */
export function SavedReview(props: SavedProps) {
  const { review, place, hasNext, onSaved, onReopen, onLeave, onAsked, onText, onAdd } = props;
  const path = `/note-import/sources/${review.id}`;
  /** Changes that are not on the server yet. They outlive the page when a save fails. */
  const draft = useDraft<{ proposal: Proposal | null; habits: Habits | null }>(draftKey(review.id), {
    proposal: null,
    habits: null,
  });
  const unsaved = draft.value.proposal;
  const [problem, setProblem] = useState<string | null>(null);
  const [isMoved, setIsMoved] = useState(false);
  /** What was sent to be added, until the server says what became of it. */
  const [sent, setSent] = useState<AddInput | null>(null);
  /** From the press until the answer. A change made meanwhile would miss what is being added. */
  const [isAdding, setIsAdding] = useState(false);
  const waiting = useRef<Proposal | null>(null);
  const { habits } = draft.value;
  const save = async (proposal: Proposal) => {
    try {
      await api("PUT", path, { editor: EDITOR, proposal, ...(habits && { habits }) });
      if (waiting.current === proposal) waiting.current = null;
      onSaved(proposal);
      // The reader may have dropped the review meanwhile, and its draft with it.
      if (hasDraft(draftKey(review.id))) draft.clear({ proposal, habits });
      setProblem(null);
      return true;
    } catch (reason) {
      // Another tab has it now, or it is gone. These changes can never be saved.
      if (reason instanceof ApiError && (reason.code === "review_moved" || reason.status === 404)) {
        waiting.current = null;
        forgetReview(review.id);
        refused.add(review.id);
        setIsMoved(true);
      }
      setProblem(messageOf(reason));
      return false;
    }
  };
  /** Save what is not saved yet, one request at a time. False when it did not work. */
  const flush = async (): Promise<boolean> => {
    while (saving.has(review.id)) await saving.get(review.id);
    if (!waiting.current) return true;
    const run = save(waiting.current).finally(() => saving.delete(review.id));
    saving.set(review.id, run);
    return run;
  };
  const latest = useRef(flush);
  useEffect(() => {
    latest.current = flush;
  });
  useEffect(() => {
    waiting.current = unsaved;
    if (!unsaved) return;
    const timer = setTimeout(() => void latest.current(), SAVE_MS);
    return () => clearTimeout(timer);
  }, [unsaved]);
  // Leaving by a link does not wait for the timer.
  useEffect(() => () => void latest.current(), []);

  const add = async (approved: AddInput) => {
    setIsAdding(true);
    try {
      await send(approved);
    } finally {
      setIsAdding(false);
    }
  };
  const send = async (approved: AddInput) => {
    // After a lost reply the same request goes again. Changes made since could miss what is already added.
    if (!sent && !(await flush())) return;
    const input = sent ?? { ...approved, sourceId: review.id, editor: EDITOR };
    setSent(input);
    try {
      await onAdd(input);
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === "review_moved") {
        setSent(null);
        setIsMoved(true);
        return setProblem(reason.message);
      }
      const status = reason instanceof ApiError ? reason.status : 0;
      // Without an answer from the server, nobody knows yet whether they were added.
      if (status !== 0 && !(sent && (status === 401 || status === 403 || status >= 500))) setSent(null);
      throw reason;
    }
  };
  const proposal = unsaved ?? review.proposal;
  const { notes } = proposal;
  const isAsking = proposal.asked !== undefined;
  const items = useMemo(
    () =>
      isAsking
        ? new Map(
            notes.map(({ id, text, kind, under }) => [
              id,
              { text, isQuote: kind === "quote", above: under?.text },
            ]),
          )
        : null,
    [notes, isAsking],
  );
  const status = problem ? (
    <Message tone="bad">
      <p>{problem}</p>
      <div>
        {isMoved ? (
          <Button onClick={onReopen}>Open it here</Button>
        ) : (
          <Button onClick={() => void flush()}>Save again</Button>
        )}
      </div>
    </Message>
  ) : (
    // Not announced, because it changes with every decision.
    <p className="small quiet">{unsaved ? "Saving…" : "Your progress is saved."}</p>
  );
  const edit = (change: (now: Proposal) => Partial<Proposal>) =>
    draft.set(({ proposal }) => {
      const now = proposal ?? review.proposal;
      return { proposal: { ...now, ...change(now) } };
    });
  const leave = () => void flush().then((isSaved) => (isSaved || isMoved) && onLeave());
  if (proposal.asked) {
    const { works } = proposal;
    return (
      <Questions
        asked={proposal.asked}
        items={items!}
        workOf={({ work }) => {
          const one = work === null ? undefined : works[work];
          if (!one) return null;
          const { title, author, medium } = one.book ?? one;
          return { id: one.book?.id ?? null, title, author, medium, kind: one.kind ?? null };
        }}
        done="Review your notes"
        state={status}
        isInert={isMoved}
        onChange={(change) => edit((now) => (now.asked ? { asked: change(now.asked) } : {}))}
        onLeave={leave}
        onDone={() => {
          draft.set(({ proposal: latest }) => {
            const now = latest ?? review.proposal;
            return { proposal: applyAnswers(now), habits: now.asked ? habitsOf(now.asked) : null };
          });
          onAsked();
        }}
      />
    );
  }
  return (
    <ReviewNotes
      proposal={proposal}
      isSent={sent !== null || isMoved || isAdding}
      isMoved={isMoved}
      place={place}
      added={review.added}
      hasNext={hasNext}
      state={status}
      onChange={edit}
      onLeave={leave}
      onText={onText}
      onAdd={add}
    />
  );
}
