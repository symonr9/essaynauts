"use client";

import { useState } from "react";
import { usePending } from "@/ui/use-pending";
import type { Answers } from "@/features/answers/client/use-answers";
import type { AnswerSettings } from "@/features/answers/shared/answers";
import { PlaceLink } from "@/features/settings/client/place";
import { api, messageOf } from "@/ui/api";
import { Button, Field, Message, Notice } from "@/ui/controls";
import { SettingRow } from "@/ui/setting-row";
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
    name: "nested",
    label: "Smaller bullets under a bullet",
    hint: "More than this become notes of their own.",
    options: [
      [0, "Always their own notes"],
      [1, "Keep 1 with it"],
      [2, "Keep up to 2 with it"],
      [3, "Keep up to 3 with it"],
      [5, "Keep up to 5 with it"],
      [20, "Keep up to 20 with it"],
    ],
  },
  {
    name: "nestedWords",
    label: "Longest group of smaller bullets to keep together",
    options: [
      [30, "30 words"],
      [60, "60 words"],
      [100, "100 words"],
      [200, "200 words"],
      [1000, "1,000 words"],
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
      ["context", "Use as context"],
    ],
  },
];

/** Whether the reader changed how imported notes are sorted, among the rules that show. */
export const isImportChanged = (settings: AnswerSettings) =>
  (settings.provider === "off"
    ? ALWAYS.map(({ name }) => name)
    : (Object.keys(DEFAULT_IMPORT) as (keyof ImportRules)[])
  ).some((name) => settings.sorting[name] !== DEFAULT_IMPORT[name]);

interface RuleProps {
  rule: Setting;
  saved: ImportRules[keyof ImportRules];
  save: (change: Partial<ImportRules>) => Promise<void>;
}

function Rule({ rule: { name, label, hint, options }, saved, save }: RuleProps) {
  const [value, hold] = usePending(saved);
  return (
    <SettingRow label={label} hint={hint}>
      {(control) => (
        <select
          {...control}
          value={String(value)}
          onChange={(event) => {
            const [next] = options.find(([one]) => String(one) === event.target.value)!;
            hold(next, save({ [name]: next }));
          }}
        >
          {options.map(([one, words]) => (
            <option key={String(one)} value={String(one)}>
              {words}
            </option>
          ))}
        </select>
      )}
    </SettingRow>
  );
}

/** How pasted notes are sorted. Each choice holds for the next import. */
export function ImportSetup({ resource, onFailed }: { resource: Answers; onFailed: () => void }) {
  const { data, error } = resource;
  const [typed, setTyped] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  if (!data) return error ? <Message tone="bad">{error}</Message> : null;
  const { sorting } = data;
  const save = (change: Partial<ImportRules>) => {
    setProblem(null);
    setNotice(null);
    const work = resource.save(() => api<AnswerSettings>("PATCH", "/answers", { sorting: change }));
    work
      .then(() => setNotice("Saved."))
      .catch((reason) => {
        setProblem(messageOf(reason));
        onFailed();
      });
    return work;
  };
  const choice = (rule: Setting) => (
    <Rule key={rule.name} rule={rule} saved={sorting[rule.name]} save={save} />
  );
  return (
    <div className="stack">
      {ALWAYS.map(choice)}
      {data.provider === "off" ? (
        <p className="small">
          <PlaceLink to="ai-summaries">Turn on AI</PlaceLink> to get suggested tags, titles and speakers.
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
