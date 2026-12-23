"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { kindLabel } from "@/features/notes/shared/notes";
import { api, messageOf } from "@/ui/api";
import { Button, Confirm, Message } from "@/ui/controls";
import { Paged } from "@/ui/paged";
import { forgetPasted } from "./choose";
import { type AddedNote, countNotes, type Review } from "../shared/review";

interface ResultProps {
  review: Review;
  onChange: (review: Review) => void;
  onAgain: () => void;
}

/** What an import brought, what it left out and a way back. */
export function Result({ review, onChange, onAgain }: ResultProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => heading.current?.focus(), [review.state]);
  useEffect(() => forgetPasted(review), [review]);
  const outcome = review.outcome!;
  const isUndone = review.state === "undone";
  const undo = async () => {
    setBusy(true);
    setError(null);
    try {
      onChange(await api<Review>("POST", `/note-imports/${review.id}/trash`, {}));
    } catch (reason) {
      setError(messageOf(reason));
    }
    setBusy(false);
  };
  const left = [
    outcome.already > 0 && `${countNotes(outcome.already)} skipped, because you imported them before.`,
    outcome.newer > 0 &&
      `${countNotes(outcome.newer)} left out as newer versions of ones you have. Yours did not change.`,
    outcome.out > outcome.newer && `${countNotes(outcome.out - outcome.newer)} left out.`,
    outcome.unanswered > 0 &&
      `${countNotes(outcome.unanswered)} still needed a choice. Import the same text again to answer.`,
    outcome.unreadable > 0 &&
      `${outcome.unreadable} ${outcome.unreadable === 1 ? "file" : "files"} could not be read.`,
    outcome.worksAdded > 0 &&
      `${outcome.worksAdded} ${outcome.worksAdded === 1 ? "work was" : "works were"} added to your library.`,
  ].filter((line) => line !== false);
  return (
    <>
      <section className="panel stack" aria-labelledby="import-result">
        <h2 id="import-result" ref={heading} tabIndex={-1}>
          {isUndone
            ? `${countNotes(outcome.trashed ?? 0)} moved to Trash`
            : `${countNotes(outcome.added)} imported`}
        </h2>
        {isUndone ? (
          outcome.kept ? (
            <p>
              {countNotes(outcome.kept)} stayed, because you changed or used{" "}
              {outcome.kept === 1 ? "it" : "them"} since.
            </p>
          ) : null
        ) : (
          left.length > 0 && (
            <ul className="stack-tight">
              {left.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )
        )}
        {error && <Message tone="bad">{error}</Message>}
        <div className="row">
          <Link className="button" data-kind="primary" href="/notes">
            Open Notes
          </Link>
          <Button onClick={onAgain}>Import more</Button>
          {!isUndone && (
            <Button icon="trash" busy={busy} onClick={() => setAsking(true)}>
              Move these to Trash
            </Button>
          )}
        </div>
      </section>
      <section className="stack" aria-label={isUndone ? "Notes that stayed" : "Imported Notes"}>
        <Paged<{ notes: AddedNote[]; total: number; next: number | null }>
          key={review.state}
          path={`/note-imports/${review.id}/added?state=${review.state}`}
          what="Notes"
        >
          {({ notes }) => (
            <ul className="stack-tight">
              {notes.map((note) => (
                <li key={note.id} className="row">
                  <span className="badge">{kindLabel(note.kind)}</span>
                  <Link className="grow" href={`/notes/${note.id}`}>
                    {note.title}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Paged>
      </section>
      <Confirm
        title="Move these Notes to Trash?"
        open={asking}
        action="Move to Trash"
        tone="primary"
        onClose={() => setAsking(false)}
        onConfirm={() => void undo()}
      >
        <p>
          Notes you changed or used since stay where they are. You can restore the others from Trash, and
          works stay in your library.
        </p>
      </Confirm>
    </>
  );
}
