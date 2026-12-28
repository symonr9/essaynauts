"use client";

import { Fragment, useRef, useState } from "react";
import { NO_DETAILS } from "@/features/library/shared/library";
import { Passage } from "@/features/notes/client/passage";
import type { QuoteItem } from "@/features/notes/shared/notes";
import { useWhy } from "@/features/search/client/found";
import type { Reason } from "@/features/search/shared/search";
import { Button, Dialog, Field } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { IconLink } from "@/ui/icon-link";
import { endQuoteDrag, partOf, startQuoteDrag } from "./quote-drag";

interface SourceCardProps {
  quote: QuoteItem;
  /** Why it was found, when it answers a search. */
  why?: Reason[];
  readOnly: boolean;
  onInsert: (quote: QuoteItem) => void;
}

/** One saved Quote. Insert all of it or only some words, by button, keyboard or dragging. */
export function SourceCard({ quote, why, readOnly, onInsert }: SourceCardProps) {
  const [choosing, setChoosing] = useState(false);
  const [missing, setMissing] = useState(false);
  const reason = useWhy(why ?? []);
  const words = useRef<HTMLSpanElement>(null);
  const passage = useRef<HTMLTextAreaElement>(null);
  const name = quote.text.slice(0, 60);
  const edition = quote.edition === NO_DETAILS ? null : quote.edition;
  const source = [quote.book?.title ?? quote.attribution, edition, quote.place].filter(Boolean);
  const insertPart = () => {
    const { selectionStart, selectionEnd } = passage.current!;
    const part = partOf(quote, selectionStart, selectionEnd);
    if (!part.text.trim()) {
      setMissing(true);
      passage.current!.focus();
      return;
    }
    setChoosing(false);
    onInsert(part);
  };
  return (
    <div
      className="stack-tight source-card"
      onDragStart={(event) => startQuoteDrag(event, quote, words.current?.firstChild as Text | null)}
      onDragEnd={endQuoteDrag}
    >
      <blockquote className="serif quote-words clamp" dir="auto">
        <span ref={words}>{quote.text}</span>
      </blockquote>
      <p className="small quiet">
        {source.length
          ? source.map((part, index) => (
              <Fragment key={index}>
                {index > 0 && ", "}
                <bdi>{part}</bdi>
              </Fragment>
            ))
          : "Source not recorded"}
        {quote.highlighted && " · Highlight"}
      </p>
      <div className="card-tools">
        <Button
          icon="quote"
          iconOnly={`Insert Quote: ${name}`}
          data-tip="Insert Quote"
          aria-disabled={readOnly}
          onClick={() => !readOnly && onInsert(quote)}
        />
        <Button
          icon="crop"
          iconOnly={`Insert some words from: ${name}`}
          data-tip="Insert some words"
          aria-disabled={readOnly}
          onClick={() => {
            if (readOnly) return;
            setMissing(false);
            setChoosing(true);
          }}
        />
        <IconLink icon="external" label={`Open: ${name}`} data-tip="Open" href={`/notes/${quote.noteId}`} />
        {reason.button}
        {!readOnly && (
          <span className="drag-handle" draggable aria-hidden="true" title="Drag into your essay">
            <Icon name="move" />
          </span>
        )}
      </div>
      {reason.text}
      <Dialog title="Insert some words" open={choosing} onClose={() => setChoosing(false)} wide>
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            insertPart();
          }}
        >
          <Field
            label="Select the words"
            hint="Drag across the words, or use Shift with the arrow keys."
            error={missing ? "Select some words first." : null}
          >
            {(control) => (
              <Passage {...control} boxRef={passage} text={quote.text} onSelect={() => setMissing(false)} />
            )}
          </Field>
          <div className="row">
            <Button type="submit" kind="primary">
              Insert these words
            </Button>
            <Button onClick={() => setChoosing(false)}>Cancel</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
