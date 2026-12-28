"use client";

import { useEffect, useState } from "react";
import type { QuoteItem } from "@/features/notes/shared/notes";
import { FoundCard, FoundGroups, Reach, Unmatched, Why } from "@/features/search/client/found";
import type { BesideReply } from "@/features/search/shared/search";
import { api, messageOf } from "@/ui/api";
import { onChanged } from "@/ui/changes";
import { Button, Message } from "@/ui/controls";
import { SourceCard } from "./source-card";

interface LibraryFindProps {
  essayId: string;
  query: string;
  readOnly: boolean;
  onInsert: (quote: QuoteItem) => void;
}

/** Everything saved that fits a search, beside the essay. A Quote can go in with its source. The rest opens. */
export function LibraryFind({ essayId, query, readOnly, onInsert }: LibraryFindProps) {
  const [{ reply, problem, asked }, setState] = useState<{
    reply: BesideReply | null;
    problem: string | null;
    asked: string;
  }>({ reply: null, problem: null, asked: "" });
  const [tries, setTries] = useState(0);
  const wanted = `${tries}:${query}`;
  useEffect(() => {
    const mine = new AbortController();
    api<BesideReply>("POST", "/search/beside", { text: query, essay: essayId }, mine.signal).then(
      (reply) => {
        if (!mine.signal.aborted) setState({ reply, problem: null, asked: wanted });
      },
      (error: unknown) => {
        if (!mine.signal.aborted) setState({ reply: null, problem: messageOf(error), asked: wanted });
      },
    );
    return () => mine.abort();
  }, [query, essayId, wanted]);
  // A window over the essay may have changed what was found.
  useEffect(() => onChanged(() => setTries((now) => now + 1)), []);
  const isCurrent = asked === wanted;
  if (isCurrent && problem) {
    return (
      <Message tone="bad">
        <p>{problem}</p>
        <div>
          <Button onClick={() => setTries(tries + 1)}>Retry</Button>
        </div>
      </Message>
    );
  }
  return (
    <div className="stack-tight" aria-busy={!isCurrent}>
      <p className="visually-hidden" role="status">
        {isCurrent && reply ? `${reply.results.length} results` : ""}
      </p>
      {reply && (
        <>
          {reply.results.length ? (
            <BesideResults reply={reply} readOnly={readOnly} onInsert={onInsert} />
          ) : (
            <p className="quiet">Nothing you saved matches that. Try other words.</p>
          )}
          <Unmatched words={reply.unmatched} />
          <Reach status={reply.status} byMeaning={reply.byMeaning} style="balanced" />
        </>
      )}
    </div>
  );
}

interface BesideResultsProps {
  reply: BesideReply;
  /** Names the list when it is not the answer to a search. */
  label?: string;
  readOnly: boolean;
  onInsert: (quote: QuoteItem) => void;
}

/** What was found, by whose words it is. A Quote can go into the essay from its card. */
export function BesideResults({ reply, label, readOnly, onInsert }: BesideResultsProps) {
  return (
    <FoundGroups results={reply.results} label={label}>
      {(found) => {
        const quote = reply.quotes[found.id];
        if (quote && !found.isThought) {
          return (
            <li key={found.id} className="card stack-tight">
              <SourceCard quote={quote} readOnly={readOnly} onInsert={onInsert} />
              <Why reasons={found.why} />
            </li>
          );
        }
        return (
          <li key={found.id}>
            <FoundCard
              found={found}
              action={
                quote && (
                  <Button
                    icon="quote"
                    aria-label={`Insert Quote: ${quote.text.slice(0, 60)}`}
                    aria-disabled={readOnly}
                    onClick={() => !readOnly && onInsert(quote)}
                  >
                    Insert Quote
                  </Button>
                )
              }
            />
          </li>
        );
      }}
    </FoundGroups>
  );
}
