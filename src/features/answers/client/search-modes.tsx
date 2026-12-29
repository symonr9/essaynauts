"use client";

import { useSearchParams } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import type { SearchStatus } from "@/features/search/shared/search";
import { useSettings } from "@/features/settings/client/settings-context";
import { messageOf } from "@/ui/api";
import { Button, Message, Tabs } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { type Resource, useResource } from "@/ui/use-resource";
import { type AnswerSettings, canAnswer } from "../shared/answers";
import { AnswerSetup, MeaningSetup } from "./answer-settings";

export type Mode = "words" | "meaning" | "answers";
const MODES: { value: Mode; label: string }[] = [
  { value: "words", label: "Words" },
  { value: "meaning", label: "Meaning" },
  { value: "answers", label: "Meaning and answers" },
];

/** What each mode does, in the order the reader meets it. */
const ABOUT: Record<Mode, { lead: string; steps: string[]; facts: [name: string, text: string][] }> = {
  words: {
    lead: "Finds the words you type.",
    steps: ["Your search", "Matching words", "Results"],
    facts: [
      ["You get", "Search across your Notes, highlights, essays, reflections and library."],
      ["It takes", "Nothing. This always works."],
      ["Limits", "It misses the same idea in other words."],
    ],
  },
  meaning: {
    lead: "Finds the same idea in other words. This is vector search.",
    steps: ["Your search", "Numbers for its meaning (a vector)", "Closest passages", "Results"],
    facts: [
      ["You get", "Search by meaning, related passages, and sources as you write."],
      ["It takes", "One download of 34 MB, and about 250 MB of memory while in use."],
      ["Limits", "It works best in English."],
    ],
  },
  answers: {
    lead: "A model writes from what search finds. This is retrieval-augmented generation, or RAG.",
    steps: ["Your search", "Closest passages", "A model writes", "Quotes checked", "Answer with sources"],
    facts: [
      ["You get", "Summaries of what you saved, and questions from your Notes."],
      [
        "It takes",
        "Claude or Ollama Cloud with your own key, which can cost money, or Ollama on this computer.",
      ],
      ["Limits", "It can misread a passage, so open a source before you rely on it."],
    ],
  },
};

type ModelState = SearchStatus["model"]["state"];
/** What would help answers find more, while they rest on words. */
const WITHOUT: Record<Exclude<ModelState, "ready">, string> = {
  none: "Add the search model to find more.",
  failed: "The search model did not download. Try again to find more.",
  downloading: "They can find more when the search model has downloaded.",
  unavailable: "Search by meaning does not work in this copy of Essaynauts.",
};
const CHOICE_HINTS: Record<ModelState, string> = {
  ready: "Open Sources beside an essay to see what fits your paragraph.",
  none: "Download the search model to use this.",
  failed: "Download the search model to use this.",
  downloading: "You can use this when the download is done.",
  unavailable: "This needs search by meaning, which does not work in this copy.",
};
const nameOf = (mode: Mode) => MODES.find(({ value }) => value === mode)!.label;

/** Which mode works now. It follows from what is set up, so nothing stored can disagree with it. */
const activeMode = (status: SearchStatus, answers: AnswerSettings): Mode =>
  canAnswer(answers) ? "answers" : status.model.state === "ready" ? "meaning" : "words";

interface SearchModesProps {
  /** The tab that shows. Null until the reader, or a link on this page, chooses one. */
  mode: Mode | null;
  onMode: (mode: Mode) => void;
  onSaved?: () => void;
}

/** The three ways to search, what each one means, and how to turn it on. */
export function SearchModes({ onSaved, ...chosen }: SearchModesProps) {
  const search = useResource<SearchStatus>("/search/status");
  const answers = useResource<AnswerSettings>("/answers");
  const { data: status, reload } = search;
  const isMoving =
    status !== undefined &&
    (status.model.state === "downloading" || (status.model.state === "ready" && status.waiting > 0));
  // Every tab says which mode is active, so each one follows a download.
  useEffect(() => {
    if (!isMoving) return;
    const timer = setInterval(() => void reload(), 1500);
    return () => clearInterval(timer);
  }, [isMoving, reload]);
  if (!search.data || !answers.data) {
    const problem = search.error ?? answers.error;
    if (!problem) return null;
    return (
      <Message tone="bad">
        <p>{problem}</p>
        <div>
          <Button onClick={() => void Promise.all([search.reload(), answers.reload()])}>Retry</Button>
        </div>
      </Message>
    );
  }
  return (
    <Modes
      search={{ ...search, data: search.data }}
      answers={{ ...answers, data: answers.data }}
      onSaved={onSaved}
      {...chosen}
    />
  );
}

type Loaded<T> = Resource<T> & { data: T };

function Modes({
  search,
  answers,
  onSaved,
  mode,
  onMode: setOpen,
}: SearchModesProps & {
  search: Loaded<SearchStatus>;
  answers: Loaded<AnswerSettings>;
}) {
  const active = activeMode(search.data, answers.data);
  const asked = useSearchParams().get("search");
  // The tab the reader is in stays open when what they do there makes another mode active.
  const [first] = useState<Mode>(MODES.find(({ value }) => value === asked)?.value ?? active);
  const open = mode ?? first;
  const { state } = search.data.model;
  const { lead, steps, facts } = ABOUT[open];
  return (
    <Tabs
      label="Search modes"
      value={open}
      onChange={setOpen}
      options={MODES.map((mode) => ({ ...mode, mark: mode.value === active ? "Active" : null }))}
    >
      <p>{lead}</p>
      {/* On a narrow screen the tab with the mark can be out of view. */}
      <p className="small quiet" role="status">
        {open === active ? "You use this now." : `You use ${nameOf(active)} now.`}
      </p>
      <ol className="mode-steps small" aria-label="How it works">
        {steps.map((step, at) => (
          <li key={step}>
            {at > 0 && <Icon name="next" />}
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <dl className="mode-facts small">
        {facts.map(([name, text]) => (
          <Fragment key={name}>
            <dt>{name}</dt>
            <dd>{text}</dd>
          </Fragment>
        ))}
      </dl>
      {open === "words" && active === "words" && (
        <div>
          <Button icon="next" onClick={() => setOpen("meaning")}>
            See what meaning adds
          </Button>
        </div>
      )}
      {open === "meaning" && (
        <>
          <MeaningSetup resource={search} />
          <WritingChoice state={state} />
        </>
      )}
      {open === "answers" && (
        <>
          {state !== "ready" && (
            <Message>
              <p>Answers use passages found by words. {WITHOUT[state]}</p>
              {state !== "unavailable" && (
                <div>
                  <Button onClick={() => setOpen("meaning")}>Open Meaning</Button>
                </div>
              )}
            </Message>
          )}
          <AnswerSetup resource={answers} onSaved={onSaved} />
        </>
      )}
    </Tabs>
  );
}

/** Whether the writing sidebar looks for sources by itself. The Sources tab has the same choice. */
function WritingChoice({ state }: { state: ModelState }) {
  const { settings, change } = useSettings();
  const [pending, setPending] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const choose = async (autoSources: boolean) => {
    setProblem(null);
    setPending(autoSources);
    try {
      await change({ autoSources });
    } catch (error) {
      setProblem(messageOf(error));
    }
    setPending(null);
  };
  return (
    <>
      <label className="choice">
        <input
          type="checkbox"
          aria-describedby="auto-sources-hint"
          disabled={state !== "ready"}
          checked={pending ?? settings.autoSources}
          onChange={(event) => void choose(event.target.checked)}
        />
        <span>
          <strong>Show sources as I write</strong>
          <span id="auto-sources-hint" className="choice-hint small quiet">
            {CHOICE_HINTS[state]}
          </span>
        </span>
      </label>
      {problem && <Message tone="bad">{problem}</Message>}
    </>
  );
}
