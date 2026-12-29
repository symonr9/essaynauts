"use client";

import { useRef, useState } from "react";
import type { AnswerSettings } from "@/features/answers/shared/answers";
import { api, messageOf } from "@/ui/api";
import { Button, Field, Message, Notice } from "@/ui/controls";
import { SettingRow } from "@/ui/setting-row";
import type { Resource } from "@/ui/use-resource";
import { DEFAULT_IMPORT, type ImportRules } from "../shared/import";

type Name = Exclude<keyof ImportRules, "wishes">;
interface Setting {
  name: Name;
  label: string;
  hint?: string;
  options: [value: ImportRules[Name], label: string][];
}
/** These need a model. Without one, nothing here suggests anything. */
const SUGGESTED: Setting[] = [
  {
    name: "topics",
    label: "Suggest tags",
    options: [
      [0, "No"],
      [1, "Up to 1 per note"],
      [2, "Up to 2 per note"],
      [3, "Up to 3 per note"],
      [5, "Up to 5 per note"],
      [10, "Up to 10 per note"],
    ],
  },
  {
    name: "knownTagsOnly",
    label: "Tags to choose from",
    options: [
      [false, "Any that fit"],
      [true, "Only tags I already use"],
    ],
  },
  {
    name: "unclear",
    label: "When it’s unclear who wrote something",
    hint: "You can check these before you import.",
    options: [
      ["sound", "Make a best guess"],
      ["quote", "Save it as a quote"],
      ["thought", "Save it as my thought"],
    ],
  },
  {
    name: "label",
    label: "A short line above a quote, like “To her”",
    options: [
      ["comment", "Keep it with the quote"],
      ["thought", "Save it as a thought"],
    ],
  },
  {
    name: "repairs",
    label: "Scanning mistakes",
    options: [
      [true, "Suggest fixes"],
      [false, "Leave them"],
    ],
  },
  {
    name: "leaveOut",
    label: "Leftover lines",
    options: [
      [true, "Suggest leaving them out"],
      [false, "Save them as thoughts"],
    ],
  },
];
const ALWAYS: Setting[] = [
  {
    name: "bullets",
    label: "Bulleted lists",
    options: [
      ["each", "One note per bullet"],
      ["together", "One note for the whole list"],
    ],
  },
  {
    name: "longQuotes",
    label: "Long quotes",
    options: [
      ["one", "Keep in one piece"],
      ["paragraphs", "Split into paragraphs"],
    ],
  },
  {
    name: "lowerHeading",
    label: "Subheadings",
    options: [
      ["tag", "Use as a tag"],
      ["chapter", "Use as part of the chapter"],
    ],
  },
];

/** Whether the reader changed how imported notes are sorted. */
export const isImportChanged = (settings: AnswerSettings) =>
  (Object.keys(DEFAULT_IMPORT) as (keyof ImportRules)[]).some(
    (name) => settings.sorting[name] !== DEFAULT_IMPORT[name],
  );

/** How pasted notes are sorted. Each choice holds for the next import. */
export function ImportSetup({ resource }: { resource: Resource<AnswerSettings> }) {
  const { data, error, set } = resource;
  const [typed, setTyped] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** One save after the other, so that an earlier reply never shows over a later choice. */
  const last = useRef<Promise<void>>(Promise.resolve());
  if (!data) return error ? <Message tone="bad">{error}</Message> : null;
  const { sorting } = data;
  const save = (change: Partial<ImportRules>) => {
    setProblem(null);
    setNotice(null);
    last.current = last.current.then(async () => {
      try {
        set(await api<AnswerSettings>("PATCH", "/answers", { sorting: change }));
        setNotice("Saved.");
      } catch (reason) {
        setProblem(messageOf(reason));
      }
    });
  };
  const choice = ({ name, label, hint, options }: Setting) => (
    <SettingRow key={name} label={label} hint={hint}>
      {(control) => (
        <select
          {...control}
          value={String(sorting[name])}
          onChange={(event) => {
            const [value] = options.find(([one]) => String(one) === event.target.value)!;
            save({ [name]: value });
          }}
        >
          {options.map(([value, words]) => (
            <option key={String(value)} value={String(value)}>
              {words}
            </option>
          ))}
        </select>
      )}
    </SettingRow>
  );
  return (
    <div className="stack">
      {ALWAYS.map(choice)}
      {data.provider === "off" ? (
        <p className="small">
          <a href="#answers">Turn on AI</a> to get suggested tags, titles and speakers.
        </p>
      ) : (
        <>
          {SUGGESTED.map(choice)}
          <form
            className="stack-tight import-wishes"
            onSubmit={(event) => {
              event.preventDefault();
              save({ wishes: typed ?? sorting.wishes });
            }}
          >
            <Field
              label="Anything else to know about your notes? (optional)"
              hint="For example: Lines in brackets are my own thoughts."
            >
              {(control) => (
                <textarea
                  {...control}
                  rows={3}
                  maxLength={500}
                  value={typed ?? sorting.wishes}
                  onChange={(event) => setTyped(event.target.value)}
                />
              )}
            </Field>
            <div>
              <Button type="submit">Save</Button>
            </div>
          </form>
        </>
      )}
      <Notice>{notice}</Notice>
      {problem && <Message tone="bad">{problem}</Message>}
    </div>
  );
}
