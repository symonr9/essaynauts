"use client";

import { useRef, useState } from "react";
import { isReady, nameOf, useAnswers, useAsking } from "@/features/answers/client/answer";
import { api, messageOf } from "@/ui/api";
import { Button, Message } from "@/ui/controls";
import { rescueFocus } from "@/ui/rescue-focus";
import { useResource } from "@/ui/use-resource";
import type { WorldResearch } from "../shared/worlds";

/** Let the reader's chosen model name what is in the book, for its world to grow from. */
export function Research({ bookId, onFound }: { bookId: string; onFound: () => void }) {
  const settings = useAnswers();
  const known = useResource<WorldResearch>(`/worlds/${bookId}/research`);
  const asking = useAsking<WorldResearch>();
  const [error, setError] = useState<string | null>(null);
  const names = known.data?.research;
  const box = useRef<HTMLDivElement>(null);
  /** Each button here is replaced by the next one. */
  const follow = () => rescueFocus(() => box.current?.querySelector<HTMLElement>("summary, button"));
  if (!names && !isReady(settings)) return null;
  const find = async () => {
    setError(null);
    const finding = asking.ask(`/worlds/${bookId}/research`, {});
    follow();
    const found = await finding;
    if (found) known.set(found);
    follow();
    if (!found) return;
    onFound();
  };
  const remove = async () => {
    setError(null);
    try {
      known.set(await api<WorldResearch>("DELETE", `/worlds/${bookId}/research`));
      follow();
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  return (
    <div className="stack-tight" aria-live="polite" ref={box}>
      {names ? (
        <details className="small">
          <summary>Researched for this world</summary>
          <p>{names}</p>
          <Button icon="trash" iconOnly="Remove the research" onClick={() => void remove()} />
        </details>
      ) : asking.busy ? (
        <div className="row small">
          <span className="working" aria-hidden="true" />
          <span>{nameOf(settings)} is thinking about this…</span>
          <Button
            icon="stop"
            iconOnly="Stop"
            onClick={() => {
              asking.stop();
              follow();
            }}
          />
        </div>
      ) : (
        <div>
          <Button
            icon="search"
            iconOnly="Research this world"
            data-tip={`Research this world: ${nameOf(settings)} will suggest places and objects based on the title, creator and year`}
            onClick={() => void find()}
          />
        </div>
      )}
      {(error ?? asking.error) && <Message tone="bad">{error ?? asking.error}</Message>}
    </div>
  );
}
