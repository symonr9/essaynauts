"use client";

import { useEffect, useRef, useState } from "react";
import type { AnswerSettings } from "@/features/answers/shared/answers";
import { api, messageOf } from "@/ui/api";
import { Button, Field, Message, Notice } from "@/ui/controls";
import { useResource } from "@/ui/use-resource";
import type { ImportRules } from "../shared/import";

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
    name: "unclear",
    label: "Words that could be the book’s or yours",
    hint: "The review marks these for you to check.",
    options: [
      ["sound", "Go by how they sound"],
      ["quote", "Make them a Quote"],
      ["thought", "Make them a Thought"],
    ],
  },
  {
    name: "topics",
    label: "Suggested tags",
    hint: "For what a Note is about. A short remark gets fewer than a long passage.",
    options: [
      [0, "None"],
      [1, "Up to 1 for each Note"],
      [2, "Up to 2 for each Note"],
      [3, "Up to 3 for each Note"],
      [5, "Up to 5 for each Note"],
      [10, "Up to 10 for each Note"],
    ],
  },
  {
    name: "knownTagsOnly",
    label: "Which tags",
    options: [
      [false, "Any that fit"],
      [true, "Only tags I already have"],
    ],
  },
  {
    name: "label",
    label: "A short line above a Quote, such as “To her”",
    options: [
      ["comment", "Is a comment on the Quote"],
      ["thought", "Is a Thought of its own"],
    ],
  },
  {
    name: "repairs",
    label: "Scanning mistakes",
    options: [
      [true, "Suggest repairs"],
      [false, "Leave the text alone"],
    ],
  },
  {
    name: "leaveOut",
    label: "Lines that belong to nothing",
    options: [
      [true, "Suggest leaving them out"],
      [false, "Keep them as Thoughts"],
    ],
  },
];
const ALWAYS: Setting[] = [
  {
    name: "lowerHeading",
    label: "A heading below another heading",
    options: [
      ["tag", "Is a tag"],
      ["chapter", "Is part of the chapter"],
    ],
  },
  {
    name: "bullets",
    label: "A bulleted list",
    options: [
      ["each", "Each bullet is a Note"],
      ["together", "The list is one Note"],
    ],
  },
  {
    name: "longQuotes",
    label: "A Quote with several paragraphs",
    options: [
      ["one", "Stays one Quote"],
      ["paragraphs", "Is divided into its paragraphs"],
    ],
  },
];

/** How pasted notes are sorted. Each choice holds for the next import. It reads the model again when `turn` rises. */
interface ImportSetupProps {
  /** Goes up when the answer settings above change. */
  turn: number;
  /** Show where a model is chosen. */
  onChooseModel: () => void;
}

export function ImportSetup({ turn, onChooseModel }: ImportSetupProps) {
  const { data, error, set, reload } = useResource<AnswerSettings>("/answers");
  const [typed, setTyped] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** One save after the other, so that an earlier reply never shows over a later choice. */
  const last = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (turn) void reload();
  }, [turn, reload]);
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
    <Field key={name} label={label} hint={hint}>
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
    </Field>
  );
  return (
    <div className="stack">
      <div className="grid">{ALWAYS.map(choice)}</div>
      {data.provider === "off" ? (
        <p className="small">
          <a href="#answers" onClick={onChooseModel}>
            Choose a model
          </a>{" "}
          to find works, speakers and tags, and to set how it reads your notes.
        </p>
      ) : (
        <>
          <div className="grid">{SUGGESTED.map(choice)}</div>
          <form
            className="stack-tight import-wishes"
            onSubmit={(event) => {
              event.preventDefault();
              save({ wishes: typed ?? sorting.wishes });
            }}
          >
            <Field
              label="Anything else about how you write (optional)"
              hint="Such as: Lines in brackets are my own thoughts."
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
