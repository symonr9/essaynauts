"use client";

import { useEffect, useRef, useState } from "react";
import { Numbered } from "@/features/search/client/found";
import type { Found } from "@/features/search/shared/search";
import { api, apiInSteps, messageOf } from "@/ui/api";
import { Button, Message } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import type { Linked } from "./linked";
import { useResource } from "@/ui/use-resource";
import { type Answer, type AnswerSettings, type AskStep, canAnswer, providerLabel } from "../shared/answers";

/** How answers are set up. Null until it is known. */
export function useAnswers(): AnswerSettings | null {
  return useResource<AnswerSettings>("/answers").data ?? null;
}
export const isReady = (settings: AnswerSettings | null) => settings !== null && canAnswer(settings);

const IDLE = { busy: false, error: null, answer: null, steps: [] };

/** One request to a model that the reader can stop. */
export function useAsking<T>() {
  const [state, setState] = useState<{
    busy: boolean;
    error: string | null;
    answer: T | null;
    /** What has happened so far, for a request that says so. */
    steps: AskStep[];
  }>(IDLE);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);
  const run = async (
    send: (signal: AbortSignal, onStep: (step: AskStep) => void) => Promise<T>,
  ): Promise<T | null> => {
    running.current?.abort();
    const mine = new AbortController();
    running.current = mine;
    setState({ ...IDLE, busy: true });
    try {
      const answer = await send(mine.signal, (step) => {
        if (running.current === mine) setState((before) => ({ ...before, steps: [...before.steps, step] }));
      });
      if (running.current === mine) setState({ ...IDLE, answer });
      return answer;
    } catch (error) {
      if (running.current === mine && !mine.signal.aborted) {
        setState({ ...IDLE, error: messageOf(error) });
      }
      return null;
    }
  };
  const stop = () => {
    running.current?.abort();
    running.current = null;
    setState(IDLE);
  };
  const ask = (path: string, body: object) => run((signal) => api<T>("POST", path, body, signal));
  const askInSteps = (path: string, body: object) =>
    run((signal, onStep) => apiInSteps<T, AskStep>(path, body, onStep, signal));
  return { ...state, ask, askInSteps, stop };
}

interface AnswerViewProps {
  busy: boolean;
  steps: AskStep[];
  error: string | null;
  answer: Answer | null;
  by: string;
  /** The passages that the page already shows, by id. Null while it is still looking for them. */
  shown: Set<string> | null;
  linked: Linked;
  onStop: () => void;
}

/** The number of each passage that a point rests on, by the id of the passage. */
export const numbersOf = (answer: Answer | null): Map<string, number> =>
  new Map(
    answer?.points.flatMap(({ sources }) => sources.map((at) => [answer.passages[at]!.id, at + 1] as const)),
  );

/** Shows what a model wrote apart from what the reader saved, with a way to check every point. */
export function AnswerView({ busy, steps, error, answer, by, shown, linked, onStop }: AnswerViewProps) {
  return (
    <>
      {/* The steps are for the eye. Hearing each one would talk over the reader. */}
      {busy && (
        <div className="panel row row-between">
          <Steps steps={steps} by={by} />
          <Button onClick={onStop}>Stop</Button>
        </div>
      )}
      <div aria-live="polite" className="stack">
        {busy && <p className="visually-hidden">{by} is reading your passages.</p>}
        {error && <Message tone="bad">{error}</Message>}
        {answer && <Written answer={answer} shown={shown} linked={linked} />}
      </div>
    </>
  );
}

/** What the server says has happened. Nothing here runs on a timer. */
function Steps({ steps, by }: { steps: AskStep[]; by: string }) {
  const found = steps.find((step) => step.at === "found")?.passages.length ?? 0;
  const has = (name: AskStep["at"]) => steps.some(({ at }) => at === name);
  const done = has("checking") ? 2 : has("found") ? 1 : 0;
  // Between two steps nothing is running, and the page does not say that it is.
  const running = has("checking") ? 2 : has("reading") ? 1 : has("found") ? null : 0;
  const count = `${found} ${found === 1 ? "passage" : "passages"}`;
  const lines = [
    { waiting: "Finding passages", now: "Finding passages", done: `Found ${count}` },
    { waiting: "Read them", now: `${by} is reading them`, done: `${by} read them` },
    {
      waiting: "Check quotations against your passages",
      now: "Checking quotations against your passages",
      done: "Checked",
    },
  ];
  return (
    <ol className="ask-steps small">
      {lines.map((line, at) => {
        const state = at < done ? "done" : at === running ? "now" : "waiting";
        return (
          <li key={at} data-state={state} aria-current={state === "now" ? "step" : undefined}>
            {state === "done" ? (
              <Icon name="check" />
            ) : (
              <span className={state === "now" ? "working" : "ask-step-mark"} aria-hidden="true" />
            )}
            {line[state]}
          </li>
        );
      })}
    </ol>
  );
}

interface WrittenProps {
  answer: Answer;
  shown: Set<string> | null;
  linked: Linked;
}

function Written({ answer, shown, linked }: WrittenProps) {
  const { points, missing, passages, by, usage } = answer;
  const numbers = numbersOf(answer);
  // A passage that the results already show stays there, with its number.
  const rest = shown ? passages.filter(({ id }) => !shown.has(id)) : [];
  const used = rest.filter(({ id }) => numbers.has(id));
  const others = rest.filter(({ id }) => !numbers.has(id));
  return (
    <section className="panel stack" aria-label="Summary">
      {by && (
        <p className="small quiet">
          Written by {by} from {passages.length} {passages.length === 1 ? "passage" : "passages"} you saved
          {usage && `. ${(usage.input + usage.output).toLocaleString()} tokens`}
        </p>
      )}
      {points.length > 0 && (
        <ul className="stack-tight answer-points">
          {points.map((point, index) => (
            <li
              key={index}
              className="prose"
              data-lit={linked.isPointLit(index) || undefined}
              {...linked.forPoint(index)}
            >
              <span dir="auto">{point.text}</span>{" "}
              {point.sources.map((at) => (
                <a key={at} className="answer-ref" href={`#source-${at + 1}`} aria-label={`Source ${at + 1}`}>
                  {at + 1}
                </a>
              ))}
            </li>
          ))}
        </ul>
      )}
      {missing && <p className={points.length ? "small quiet" : undefined}>{missing}</p>}
      {used.length > 0 && <Sources passages={used} numbers={numbers} linked={linked} />}
      {others.length > 0 && (
        <details>
          <summary>
            {others.length} other {others.length === 1 ? "passage" : "passages"} it read
          </summary>
          <Sources passages={others} numbers={numbers} linked={linked} />
        </details>
      )}
    </section>
  );
}

interface SourcesProps {
  passages: Found[];
  numbers: Map<string, number>;
  linked: Linked;
}

function Sources({ passages, numbers, linked }: SourcesProps) {
  return (
    <ul className="stack-tight" aria-label="Sources">
      {passages.map((found) => (
        <Numbered key={found.id} found={found} number={numbers.get(found.id)} linked={linked} />
      ))}
    </ul>
  );
}

export const nameOf = (settings: AnswerSettings | null) =>
  settings ? providerLabel(settings.provider) : "The model";
