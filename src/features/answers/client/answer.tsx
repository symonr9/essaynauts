"use client";

import { useEffect, useRef, useState } from "react";
import { FoundCard } from "@/features/search/client/found";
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
  onStop: () => void;
}

/** Shows what a model wrote apart from what the reader saved, with a way to check every point. */
export function AnswerView({ busy, error, answer, by, onStop }: AnswerViewProps) {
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
      {answer && <Written answer={answer} />}
    </div>
  );
}

function Written({ answer }: { answer: Answer }) {
  const { points, missing, passages, by, usage } = answer;
  const used = [...new Set(points.flatMap((point) => point.sources))].sort((one, other) => one - other);
  const others = passages.filter((_, at) => !used.includes(at));
  return (
    <section className="panel stack" aria-label="Answer">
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
      {used.length > 0 && <Sources passages={passages} shown={used} />}
      {others.length > 0 && (
        <details>
          <summary>
            {others.length} other {others.length === 1 ? "passage" : "passages"} it read
          </summary>
          <Sources
            passages={passages}
            shown={passages.map((_, at) => at).filter((at) => !used.includes(at))}
          />
        </details>
      )}
    </section>
  );
}

function Sources({ passages, shown }: { passages: Found[]; shown: number[] }) {
  return (
    <ul className="stack-tight" aria-label="Sources">
      {shown.map((at) => (
        <li key={at} id={`source-${at + 1}`} tabIndex={-1} className="focus-target">
          <FoundCard found={passages[at]!} number={at + 1} />
        </li>
      ))}
    </ul>
  );
}

export const nameOf = (settings: AnswerSettings | null) =>
  settings ? providerLabel(settings.provider) : "The model";
