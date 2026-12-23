"use client";

import Link from "next/link";
import { Fragment, useRef, useState } from "react";
import { Passage } from "@/features/notes/client/passage";
import type { QuoteItem } from "@/features/notes/shared/notes";
import { Button, Dialog, Field } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { endQuoteDrag, partOf, startQuoteDrag } from "./quote-drag";

interface SourceCardProps {
  quote: QuoteItem;
  readOnly: boolean;
  onInsert: (quote: QuoteItem) => void;
}

/** One saved Quote. Insert all of it or only some words, by button, keyboard or dragging. */
export function SourceCard({ quote, readOnly, onInsert }: SourceCardProps) {
  const [choosing, setChoosing] = useState(false);
  const [missing, setMissing] = useState(false);
  const words = useRef<HTMLSpanElement>(null);
  const passage = useRef<HTMLTextAreaElement>(null);
  const name = quote.text.slice(0, 60);
  const source = [quote.book?.title ?? quote.attribution, quote.edition, quote.place].filter(Boolean);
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
      className="stack-tight"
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
      <div className="row">
        <Button
          icon="quote"
          aria-label={`Insert Quote: ${name}`}
          aria-disabled={readOnly}
          onClick={() => !readOnly && onInsert(quote)}
        >
          Insert Quote
        </Button>
        <Button
          aria-label={`Insert some words from: ${name}`}
          aria-disabled={readOnly}
          onClick={() => {
            if (readOnly) return;
            setMissing(false);
            setChoosing(true);
          }}
        >
          Insert some words
        </Button>
        {!readOnly && (
          <span className="drag-handle" draggable aria-hidden="true" title="Drag into your essay">
            <Icon name="move" />
          </span>
        )}
        <Link className="small" href={`/notes/${quote.noteId}`} aria-label={`Open: ${name}`}>
          Open
        </Link>
      </div>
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
