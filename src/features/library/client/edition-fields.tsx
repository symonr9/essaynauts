"use client";

import { Field } from "@/ui/controls";
import type { Edition } from "../shared/library";
import type { Medium } from "../shared/media";

/** What the reader typed. Numbers stay text until the form is sent. */
export interface EditionValues {
  isbn: string;
  binding: string;
  publisher: string;
  year: string;
  pages: string;
  language: string;
  contents: string;
}

export const NO_EDITION: EditionValues = {
  isbn: "",
  binding: "",
  publisher: "",
  year: "",
  pages: "",
  language: "",
  contents: "",
};

export const editionText = (edition: Edition): EditionValues => ({
  isbn: edition.isbn ?? "",
  binding: edition.binding ?? "",
  publisher: edition.publisher ?? "",
  year: edition.year?.toString() ?? "",
  pages: edition.pages?.toString() ?? "",
  language: edition.language ?? "",
  contents: edition.contents ?? "",
});

const number = (value: string) => (value.trim() ? Number(value) : null);
export const editionValues = (value: EditionValues) => ({
  ...value,
  year: number(value.year),
  pages: number(value.pages),
});

interface EditionField {
  name: Exclude<keyof EditionValues, "contents">;
  label: string;
  hint?: string;
  numeric?: boolean;
}
const FIELDS: EditionField[] = [
  { name: "isbn", label: "ISBN", hint: "10 or 13 digits." },
  { name: "binding", label: "Format", hint: "For example Paperback or E-book." },
  { name: "publisher", label: "Publisher" },
  { name: "year", label: "Year of this edition", numeric: true },
  { name: "pages", label: "Pages", numeric: true },
  { name: "language", label: "Language" },
];

/** A version of anything but a book has no pages, ISBN or contents. */
const VERSION_FIELDS: Record<Exclude<Medium, "book">, string> = {
  film: "For example Director’s cut.",
  show: "For example the original or a dubbed version.",
  game: "For example PC or Switch.",
  article: "For example an updated or translated version.",
  talk: "For example a longer cut or a dubbed version.",
};
const fieldsFor = (medium: Medium): EditionField[] =>
  medium === "book"
    ? FIELDS
    : [
        { name: "binding", label: "Version", hint: VERSION_FIELDS[medium] },
        { name: "year", label: "Year of this version", numeric: true },
        { name: "language", label: "Language of this version" },
      ];

interface EditionFieldsProps {
  medium: Medium;
  value: EditionValues;
  onChange: (value: EditionValues) => void;
}

export function EditionFields(props: EditionFieldsProps) {
  return (
    <div className="grid">
      {fieldsFor(props.medium).map(({ name, label, hint, numeric }) => (
        <Field key={name} label={label} hint={hint}>
          {(control) => (
            <input
              {...control}
              inputMode={numeric ? "numeric" : undefined}
              pattern={numeric ? "[0-9]*" : undefined}
              title={numeric ? "Use numbers only." : undefined}
              maxLength={200}
              autoComplete="off"
              spellCheck={false}
              value={props.value[name]}
              onChange={(event) => props.onChange({ ...props.value, [name]: event.target.value })}
            />
          )}
        </Field>
      ))}
      {props.medium === "book" && (
        <Field
          label="Works in this edition"
          hint="For anthologies. Put each title on its own line, in order."
        >
          {(control) => (
            <textarea
              {...control}
              dir="auto"
              rows={3}
              maxLength={10_000}
              value={props.value.contents}
              onChange={(event) => props.onChange({ ...props.value, contents: event.target.value })}
            />
          )}
        </Field>
      )}
    </div>
  );
}
