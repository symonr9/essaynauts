"use client";

import { useEffect, useRef, useState } from "react";
import { Numbered } from "@/features/search/client/found";
import type { Found } from "@/features/search/shared/search";
import { api, messageOf } from "@/ui/api";
import { Button, Message } from "@/ui/controls";
import { useResource } from "@/ui/use-resource";
import { type Answer, type AnswerSettings, canAnswer, providerLabel } from "../shared/answers";

/** How answers are set up. Null until it is known. */
export function useAnswers(): AnswerSettings | null {
  return useResource<AnswerSettings>("/answers").data ?? null;
}
export const isReady = (settings: AnswerSettings | null) => settings !== null && canAnswer(settings);

/** One request to a model that the reader can stop. */
export function useAsking<T>() {
  const [state, setState] = useState<{ busy: boolean; error: string | null; answer: T | null }>({
    busy: false,
    error: null,
    answer: null,
  });
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);
  const ask = async (path: string, body: object): Promise<T | null> => {
    running.current?.abort();
    const mine = new AbortController();
    running.current = mine;
    setState({ busy: true, error: null, answer: null });
    try {
      const answer = await api<T>("POST", path, body, mine.signal);
      if (running.current === mine) setState({ busy: false, error: null, answer });
      return answer;
    } catch (error) {
      if (running.current === mine && !mine.signal.aborted) {
        setState({ busy: false, error: messageOf(error), answer: null });
      }
      return null;
    }
  };
  const stop = () => {
    running.current?.abort();
    running.current = null;
    setState({ busy: false, error: null, answer: null });
  };
  return { ...state, ask, stop };
}

interface AnswerViewProps {
  busy: boolean;
  error: string | null;
  answer: Answer | null;
  by: string;
  /** The passages that the page already shows, by id. Null while it is still looking for them. */
  shown: Set<string> | null;
  onStop: () => void;
}

/** The number of each passage that a point rests on, by the id of the passage. */
export const numbersOf = (answer: Answer | null): Map<string, number> =>
  new Map(
    answer?.points.flatMap(({ sources }) => sources.map((at) => [answer.passages[at]!.id, at + 1] as const)),
  );

/** Shows what a model wrote apart from what the reader saved, with a way to check every point. */
export function AnswerView({ busy, error, answer, by, shown, onStop }: AnswerViewProps) {
  return (
    <div aria-live="polite" className="stack">
      {busy && (
        <div className="message" data-tone="info">
          <span className="working" aria-hidden="true" />
          <div className="row row-between">
            <p>{by} is reading your passages…</p>
            <Button onClick={onStop}>Stop</Button>
          </div>
        </div>
      )}
      {error && <Message tone="bad">{error}</Message>}
      {answer && <Written answer={answer} shown={shown} />}
    </div>
  );
}

function Written({ answer, shown }: { answer: Answer; shown: Set<string> | null }) {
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
            <li key={index} className="prose">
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
      {used.length > 0 && <Sources passages={used} numbers={numbers} />}
      {others.length > 0 && (
        <details>
          <summary>
            {others.length} other {others.length === 1 ? "passage" : "passages"} it read
          </summary>
          <Sources passages={others} numbers={numbers} />
        </details>
      )}
    </section>
  );
}

function Sources({ passages, numbers }: { passages: Found[]; numbers: Map<string, number> }) {
  return (
    <ul className="stack-tight" aria-label="Sources">
      {passages.map((found) => (
        <Numbered key={found.id} found={found} number={numbers.get(found.id)} />
      ))}
    </ul>
  );
}

export const nameOf = (settings: AnswerSettings | null) =>
  settings ? providerLabel(settings.provider) : "The model";
