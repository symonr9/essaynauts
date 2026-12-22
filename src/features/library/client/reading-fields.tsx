"use client";

import { Field } from "@/ui/controls";
import { RatingInput } from "@/ui/rating";
import { type Book, type Status, STATUSES } from "../shared/library";
import { type Medium, wordsFor } from "../shared/media";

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
}

/** How the reading went. Adding a book and a book's own page ask the same things. */
export function ReadingFields({ medium, value, onChange, statusHint }: ReadingFieldsProps) {
  const words = wordsFor(medium);
  const day = (name: "startedOn" | "finishedOn", label: string) => (
    <Field label={label}>
      {(control) => (
        <input
          {...control}
          type="date"
          value={value[name]}
          onChange={(event) => onChange({ [name]: event.target.value })}
        />
      )}
    </Field>
  );
  return (
    <>
      <div className="grid">
        <Field label="Rating">
          {({ id }) => (
            <RatingInput id={id} value={value.rating} onChange={(rating) => onChange({ rating })} />
          )}
        </Field>
        <Field label={medium === "book" ? "Reading status" : "Status"} hint={statusHint}>
          {(control) => (
            <select
              {...control}
              value={value.status}
              onChange={(event) => onChange({ status: event.target.value as Status })}
            >
              {STATUSES.map((status) => (
                <option key={status.value} value={status.value}>
                  {words.status[status.value]}
                </option>
              ))}
            </select>
          )}
        </Field>
        {day("startedOn", "Started on")}
        {day("finishedOn", "Finished on")}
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
