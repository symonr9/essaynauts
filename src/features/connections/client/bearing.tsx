"use client";

import { useId, useState } from "react";
import { isReady, nameOf, useAnswers, useAsking } from "@/features/answers/client/answer";
import type { Suggestion } from "@/features/answers/shared/answers";
import { FoundList } from "@/features/search/client/found";
import type { Found, SearchInput, SearchReply } from "@/features/search/shared/search";
import { api, messageOf } from "@/ui/api";
import { Button, Message } from "@/ui/controls";
import type { Challenge } from "../shared/challenges";

interface BearingProps {
  asked: Challenge;
  /** The essay this is about. Its own words are never offered as evidence for it. */
  essay: string | null;
  /** The Note this is about, for the same reason. */
  note: string | null;
  onQuestion: (question: string) => void;
}

/** Set a claim beside what the reader saved: the passages that bear on it, and a question that rests on them. */
export function Bearing({ asked, essay, note, onQuestion }: BearingProps) {
  const settings = useAnswers();
  const asking = useAsking<Suggestion>();
  const [found, setFound] = useState<Found[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const find = async () => {
    setBusy(true);
    setError(null);
    asking.stop();
    try {
      const input: SearchInput = { text: asked.passage, style: "themes", essay };
      const { results } = await api<SearchReply>("POST", "/search", input);
      setFound(results.filter(({ root }) => !(root.kind === "note" && root.id === note)).slice(0, 5));
    } catch (reason) {
      setError(messageOf(reason));
    }
    setBusy(false);
  };
  const suggest = async () => {
    setFound(null);
    setError(null);
    const suggestion = await asking.ask("/answers/question", {
      passage: asked.passage,
      essay,
      note,
    });
    if (suggestion) onQuestion(suggestion.question);
  };
  const { answer } = asking;
  const reads = useId();
  return (
    <>
      <Button icon="search" iconOnly="What I saved about this" busy={busy} onClick={() => void find()} />
      {isReady(settings) &&
        (asking.busy ? (
          <Button icon="stop" iconOnly={`Stop ${nameOf(settings)}`} onClick={asking.stop} />
        ) : (
          <Button
            icon="new"
            iconOnly="Question from my notes"
            aria-describedby={reads}
            onClick={() => void suggest()}
          />
        ))}
      {isReady(settings) && !asking.busy && (
        <p id={reads} className="small quiet">
          {nameOf(settings)} reads this text and your related notes
        </p>
      )}
      <div className="stack-tight tools-result" aria-live="polite">
        {asking.busy && (
          <p className="row small quiet">
            <span className="working" aria-hidden="true" />
            {nameOf(settings)} is reading your notes on this…
          </p>
        )}
        {(error ?? asking.error) && <Message tone="bad">{error ?? asking.error}</Message>}
        {answer && (
          <>
            <p className="small prose" dir="auto">
              {answer.connection}
            </p>
            <FoundList results={answer.passages} label="Notes behind this question" />
            <p className="small quiet">Question by {answer.by}</p>
          </>
        )}
        {found &&
          (found.length ? (
            <FoundList results={found} label="What you saved about this" />
          ) : (
            <p className="small quiet">You haven’t saved anything about this yet.</p>
          ))}
      </div>
    </>
  );
}
