"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button, Field } from "@/ui/controls";

const BOOK = { title: "The Orchard Gate", author: "A. Vale", page: "17" };
const SENTENCES = [
  "The gate had stood open all winter, and nobody would say who had left it so.",
  "When my brother asked, I told him the wind had done it.",
  "He nodded, and went out with a rope to tie it shut against a wind we both knew was not blowing.",
];
const STEPS = [
  "Keep the exact words",
  "Add what you think",
  "Test a claim",
  "Write with the source beside you",
];
const CLAIM = "Keeping quiet about the gate was a kindness.";
const ANSWERS = [
  { value: "keep", label: "I still agree" },
  { value: "qualify", label: "It depends" },
  { value: "revise", label: "I changed my mind" },
  { value: "open", label: "I’m not sure yet" },
] as const;

/** A made-up book and essay to try. Everything stays in this component, so nothing reaches the library. */
export function ExamplePage() {
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState(2);
  const [thought, setThought] = useState("");
  const [answer, setAnswer] = useState<(typeof ANSWERS)[number]["value"] | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current) heading.current?.focus();
  }, [step]);
  const go = (next: number) => {
    moved.current = true;
    setStep(next);
  };
  const source = `${BOOK.author}, ${BOOK.title}, p. ${BOOK.page}`;
  return (
    <section className="panel stack" aria-labelledby="example-title">
      <p className="row small">
        <span className="badge">Example</span>
        <span className="quiet">
          Step {step + 1} of {STEPS.length}. This book is made up, and nothing here is saved.
        </span>
      </p>
      <h1 id="example-title" ref={heading} tabIndex={-1}>
        {STEPS[step]}
      </h1>
      {step === 0 && (
        <fieldset className="stack-tight">
          <legend>
            You are reading <cite>{BOOK.title}</cite> by {BOOK.author}. Choose a sentence worth keeping.
          </legend>
          {SENTENCES.map((sentence, index) => (
            <label key={sentence} className="choice">
              <input
                type="radio"
                name="example-sentence"
                checked={picked === index}
                onChange={() => setPicked(index)}
              />
              <span className="serif">{sentence}</span>
            </label>
          ))}
        </fieldset>
      )}
      {step > 0 && (
        <figure className="card">
          <blockquote className="serif prose">{SENTENCES[picked]}</blockquote>
          <figcaption className="small quiet">{source}</figcaption>
        </figure>
      )}
      {step === 1 && (
        <Field
          label="Your thought"
          hint="Your thoughts are kept separate from the quote, so you can always tell them apart."
        >
          {(control) => (
            <textarea
              {...control}
              dir="auto"
              value={thought}
              onChange={(event) => setThought(event.target.value)}
            />
          )}
        </Field>
      )}
      {step === 2 && (
        <section className="stack-tight" aria-label="Challenge my thinking">
          <p>
            Someone claims: <strong>{CLAIM}</strong>
          </p>
          <p className="serif">
            What is the best reason to keep this claim, and what would change your mind?
          </p>
          <fieldset className="stack-tight">
            <legend>What do you think now?</legend>
            {ANSWERS.map(({ value, label }) => (
              <label key={value} className="choice">
                <input
                  type="radio"
                  name="example-claim"
                  checked={answer === value}
                  onChange={() => setAnswer(value)}
                />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
          <p className="small quiet">
            There’s no right answer. In your own library, Challenge my thinking saves your answer with the
            date and the quotes you looked at.
          </p>
        </section>
      )}
      {step === 3 && (
        <article className="card" aria-label="Example essay">
          <h2 className="serif">What the brother knew</h2>
          <p className="prose">
            {thought || "He does not call it a lie. He ties the gate shut, and that is how he says he knows."}
          </p>
          <p className="small quiet">
            In your own essay, Insert quote adds the words and their source together. Once your essay is long
            enough, you can discover a new creature from it.
          </p>
        </article>
      )}
      <div className="row">
        {step > 0 && (
          <Button icon="back" onClick={() => go(step - 1)}>
            Back
          </Button>
        )}
        {step < STEPS.length - 1 ? (
          <>
            <Button kind="primary" icon="next" onClick={() => go(step + 1)}>
              Next
            </Button>
            <Link className="button" data-kind="quiet" href="/">
              Exit example
            </Link>
          </>
        ) : (
          <>
            <Link className="button" data-kind="primary" href="/library">
              Add my first work
            </Link>
            <Link className="button" href="/library/import">
              Import what I have
            </Link>
            <Link className="button" href="/essays/new">
              Start a blank essay
            </Link>
          </>
        )}
      </div>
    </section>
  );
}
