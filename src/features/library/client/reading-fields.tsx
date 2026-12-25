"use client";

import { useId } from "react";
import { Field, StagePicker } from "@/ui/controls";
import type { IconName } from "@/ui/icon";
import { RatingInput } from "@/ui/rating";
import { type Book, type Status, STATUSES } from "../shared/library";
import { type Medium, type StatusWords, wordsFor } from "../shared/media";
import { ReadingDate } from "./reading-date";

/** Each status in the order a reading goes, with setting it aside off the path. */
export const statusStages = (words: StatusWords) =>
  STATUSES.map(({ value }) => ({
    value,
    label: words[value],
    icon: `status-${value}` as IconName,
    aside: value === "stopped",
  }));

/** What the reader typed. The number stays text until the form is sent. */
export interface ReadingValues {
  status: Status;
  rating: number | null;
  startedOn: string;
  finishedOn: string;
  readCount: string;
  reflection: string;
}

export const NO_READING: ReadingValues = {
  status: "unread",
  rating: null,
  startedOn: "",
  finishedOn: "",
  readCount: "",
  reflection: "",
};

export const readingText = (book: Book): ReadingValues => ({
  status: book.status,
  rating: book.rating,
  startedOn: book.startedOn ?? "",
  finishedOn: book.finishedOn ?? "",
  readCount: book.readCount ? String(book.readCount) : "",
  reflection: book.reflection ?? "",
});

/** Ready to send, apart from how many times it was read. Finishing a book counts on its own. */
export const readingValues = ({ status, rating, startedOn, finishedOn, reflection }: ReadingValues) => ({
  status,
  rating,
  startedOn: startedOn || null,
  finishedOn: finishedOn || null,
  reflection,
});

interface ReadingFieldsProps {
  medium: Medium;
  value: ReadingValues;
  onChange: (change: Partial<ReadingValues>) => void;
  statusHint?: string;
  /** Only the status, or only what is left. Without this, all of it. */
  only?: "status" | "rest";
}

/** How the reading went. Adding a book and a book's own page ask the same things. */
export function ReadingFields({ medium, value, onChange, statusHint, only }: ReadingFieldsProps) {
  const words = wordsFor(medium);
  const datesHint = useId();
  const status = only !== "rest" && (
    <StagePicker<Status>
      legend={medium === "book" ? "Reading status" : "Status"}
      name="status"
      value={value.status}
      options={statusStages(words.status)}
      hint={statusHint}
      onChange={(status) => onChange({ status })}
    />
  );
  if (only === "status") return status;
  return (
    <>
      <div className="grid">
        <Field label="Rating">
          {({ id }) => (
            <RatingInput id={id} value={value.rating} onChange={(rating) => onChange({ rating })} />
          )}
        </Field>
      </div>
      {status}
      <div className="grid reading-days">
        <ReadingDate
          legend="Started on"
          aria-describedby={datesHint}
          value={value.startedOn}
          onChange={(startedOn) => onChange({ startedOn })}
        />
        <ReadingDate
          legend="Finished on"
          aria-describedby={datesHint}
          value={value.finishedOn}
          onChange={(finishedOn) => onChange({ finishedOn })}
        />
      </div>
      <p id={datesHint} className="small quiet">
        Both are optional, and a year alone is enough.
      </p>
      <div className="grid">
        <Field label={words.times} hint={words.timesHint}>
          {(control) => (
            <input
              {...control}
              inputMode="numeric"
              pattern="[0-9]{1,3}"
              title="Use digits only."
              autoComplete="off"
              value={value.readCount}
              onChange={(event) => onChange({ readCount: event.target.value })}
            />
          )}
        </Field>
      </div>
      <Field label="Your reflection">
        {(control) => (
          <textarea
            {...control}
            dir="auto"
            maxLength={50_000}
            value={value.reflection}
            onChange={(event) => onChange({ reflection: event.target.value })}
          />
        )}
      </Field>
    </>
  );
}
