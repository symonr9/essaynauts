"use client";

import { useRef, useState } from "react";
import type { QuoteItem } from "@/features/notes/shared/notes";
import { explain, type QuoteSuggestions } from "@/features/search/shared/search";
import { api, messageOf } from "@/ui/api";
import { Button, Message } from "@/ui/controls";
import { SourceCard } from "./source-card";
import type { EssayText } from "./word-tools";

interface SuggestedProps {
  essayId: string;
  text: EssayText;
  readOnly: boolean;
  onInsert: (quote: QuoteItem) => void;
}

/** Saved Quotes that bear on the paragraph being written. It looks only when asked. */
export function Suggested({ essayId, text, readOnly, onInsert }: SuggestedProps) {
  const [found, setFound] = useState<QuoteSuggestions["quotes"] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const turn = useRef(0);
  const section = useRef<HTMLElement>(null);
  const find = async () => {
    const words = (text.passage() || text.paragraph()).trim();
    setFound(null);
    setProblem(null);
    if (!words) return setProblem("Put the cursor in a paragraph with some words first.");
    const mine = ++turn.current;
    setBusy(true);
    try {
      const { quotes } = await api<QuoteSuggestions>("POST", "/search/quotes", {
        text: words,
        essay: essayId,
      });
      if (mine === turn.current) setFound(quotes);
    } catch (error) {
      if (mine === turn.current) setProblem(messageOf(error));
    }
    if (mine === turn.current) setBusy(false);
  };
  return (
    <section className="stack-tight" aria-label="Quotes for this paragraph" ref={section}>
      <div className="row">
        <Button icon="search" busy={busy} onClick={() => void find()}>
          Quotes for this paragraph
        </Button>
        {found && (
          <Button
            kind="quiet"
            icon="close"
            iconOnly="Close these Quotes"
            onClick={() => {
              setFound(null);
              section.current?.querySelector("button")?.focus();
            }}
          />
        )}
      </div>
      <div aria-live="polite" className="stack-tight">
        {problem && <Message>{problem}</Message>}
        {found &&
          (found.length ? (
            <ul className="stack-tight">
              {found.map((quote) => (
                <li key={quote.id} className="card stack-tight">
                  <SourceCard quote={quote} readOnly={readOnly} onInsert={onInsert} />
                  {quote.why.length > 0 && (
                    <details className="small">
                      <summary>Why this match?</summary>
                      <p>{explain(quote.why)}</p>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="small quiet">No saved Quote is close to this paragraph.</p>
          ))}
      </div>
    </section>
  );
}
