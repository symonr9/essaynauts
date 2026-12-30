"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { BookCover } from "@/features/library/client/cover";
import { BookPicker } from "@/features/library/client/book-picker";
import { kindName, type Medium } from "@/features/library/shared/media";
import { Button } from "@/ui/controls";
import type { Asked, Question } from "../shared/questions";

/** What the slide shows for one Note or source. */
export interface AskedItem {
  text: string;
  isQuote?: boolean;
  /** Some of its plain text, for the question whose words those are. */
  sample?: string[];
  /** The line above that it stands under. */
  above?: string;
}
interface AskedWork {
  id: string | null;
  title: string;
  author: string;
  medium: Medium;
  kind: string | null;
}

interface Words {
  /** Short, for the list at the end. */
  name: string;
  ask: (question: Question, total: number) => string;
  /** Each answer, and how the list at the end says it. */
  answers: [value: string, label: string, said: string | ((question: Question) => string)][];
  /** What one tick stands for. */
  unit: string;
}
const these = (total: number, one: string, many = `${one}s`) =>
  total === 1 ? `this ${one}` : `these ${total} ${many}`;
const sources = (total: number) => `${total} ${total === 1 ? "source" : "sources"}`;
const isOne = (total: number) => total === 1;

/** The app words every question itself. A model only points to the lines that a question is about. */
const WORDS: Record<Question["type"], Words> = {
  work: {
    name: "Source",
    ask: (_, total) => `${isOne(total) ? "Is" : "Are"} ${these(total, "note")} from here?`,
    answers: [
      ["yes", "Yes", ""],
      ["other", "Choose from your library", ({ book }) => book?.title ?? "Something else"],
      ["none", "No source", "No source"],
    ],
    unit: "note",
  },
  kind: {
    name: "Quote or thought",
    ask: (_, total) =>
      isOne(total)
        ? "Is this a quote or your own thought?"
        : `Are ${these(total, "line")} quotes or your own thoughts?`,
    answers: [
      ["quote", "Quotes", "Quotes"],
      ["thought", "My thoughts", "Thoughts"],
    ],
    unit: "note",
  },
  speaker: {
    name: "Speaker",
    ask: ({ name }, total) => `Did ${name} say ${isOne(total) ? "this" : `these ${total} quotes`}?`,
    answers: [
      ["yes", "Yes", ({ name }) => name],
      ["no", "No", "No name"],
    ],
    unit: "quote",
  },
  heading: {
    name: "Heading",
    ask: ({ name }) => `What is “${name}”?`,
    answers: [
      ["chapter", "A chapter", "A chapter"],
      ["tag", "A tag", "A tag"],
      ["work", "A source of its own", "A source of its own"],
    ],
    unit: "note",
  },
  bullets: {
    name: "Smaller bullets",
    ask: (_, total) =>
      isOne(total)
        ? "Should this bullet be its own note?"
        : `Should ${these(total, "bullet")} be separate notes?`,
    answers: [
      ["apart", "Make them separate", "Separate notes"],
      ["together", "Keep them with the line above", "Kept with the line above"],
    ],
    unit: "bullet",
  },
  words: {
    name: "Split words",
    ask: (_, total) => `Join the split words in ${these(total, "note")}?`,
    answers: [
      ["yes", "Join them", "Joined"],
      ["no", "Leave them", "Left as they are"],
    ],
    unit: "note",
  },
  copied: {
    name: "Bible passages",
    ask: (_, total) =>
      `${isOne(total) ? "This looks" : `These ${total} look`} copied from the Bible. Import ${isOne(total) ? "it" : "them"}?`,
    answers: [
      ["out", "Leave out", "Left out"],
      ["keep", "Import", "Imported"],
    ],
    unit: "passage",
  },
  show: {
    name: "Podcast or series",
    ask: ({ name }) => `Are these all from “${name}”?`,
    answers: [
      ["yes", "Yes", ({ name, notes }) => `${name}, ${sources(notes.length)}`],
      ["no", "No", "Kept as they are"],
    ],
    unit: "source",
  },
  person: {
    name: "Name",
    ask: ({ name }) => `Is this the same person, ${name}?`,
    answers: [
      ["yes", "Yes", ({ name }) => name],
      ["no", "No", "Different people"],
    ],
    unit: "source",
  },
  part: {
    name: "Heading",
    ask: ({ name }) => `What is “${name}”?`,
    answers: [
      ["each", "A group of separate sources", "Separate sources"],
      ["one", "One source with parts", "One source"],
    ],
    unit: "source",
  },
  unmarked: {
    name: "Unmarked text",
    ask: (_, total) => `Is the plain text in ${these(total, "source")} yours or quoted?`,
    answers: [
      ["thought", "My thoughts", "Thoughts"],
      ["quote", "Quotes", "Quotes"],
    ],
    unit: "source",
  },
};
const saidOf = (question: Question, work: AskedWork | null) => {
  if (question.type === "work" && question.answer === "yes") return work?.title ?? "";
  const said = WORDS[question.type].answers.find(([value]) => value === question.answer)![2];
  return typeof said === "string" ? said : said(question);
};

interface QuestionsProps {
  asked: Asked;
  items: ReadonlyMap<string, AskedItem>;
  workOf?: (question: Question) => AskedWork | null;
  /** The button at the end. */
  done: string;
  state?: ReactNode;
  isInert?: boolean;
  onChange: (change: (now: Asked) => Asked) => void;
  onLeave: () => void;
  onDone: () => void;
}

/** A few questions, one slide at a time. Each covers many Notes, and the reader can take some of them out of it. */
export function Questions(props: QuestionsProps) {
  const { asked, items, workOf = () => null, done, state, isInert, onChange, onLeave, onDone } = props;
  const { questions } = asked;
  const at = Math.min(asked.at, questions.length);
  const question = questions[at];
  const [isPicking, setIsPicking] = useState(false);
  /** Which way the next slide comes in. */
  const [way, setWay] = useState<"on" | "back" | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(at);
  useEffect(() => {
    if (shown.current !== at) heading.current?.focus();
    shown.current = at;
  }, [at]);
  const go = (to: number, isAnswer = false) => {
    setWay(to > at ? "on" : "back");
    onChange((now) => ({
      at: to,
      // Going on from a slide agrees with what it shows. Skipping to the end does not.
      questions: now.questions.map((one, index) => {
        if (index !== at) return one;
        // Without a choice from the library, the guess stays as it was.
        if (one.answer === "other" && !one.book) return { ...one, answer: "yes", isAnswered: false };
        return isAnswer ? { ...one, isAnswered: true } : one;
      }),
    }));
  };
  const change = (part: Partial<Question>) =>
    onChange((now) => ({
      ...now,
      questions: now.questions.map((one, index) => (index === at ? { ...one, ...part } : one)),
    }));
  const next = () => {
    if (!question) return onDone();
    if (question.type === "work" && question.answer === "other" && !question.book) return setIsPicking(true);
    go(at + 1, true);
  };
  return (
    <div className="stack ask">
      <div className="import-lead" inert={isInert}>
        <p role="status" className="quiet">
          {question ? `Question ${at + 1} of ${questions.length}` : "Your answers"}
        </p>
        <div className="row">
          <Button icon="clock" iconOnly="Finish later" onClick={onLeave} />
          {question && (
            <Button kind="quiet" onClick={() => go(questions.length)}>
              Use best guesses
            </Button>
          )}
        </div>
      </div>
      <div className="ask-slides" inert={isInert}>
        <section
          key={at}
          className="panel stack ask-slide"
          data-way={way ?? undefined}
          aria-labelledby="ask-heading"
        >
          <h2 ref={heading} id="ask-heading" tabIndex={-1} className="focus-target">
            {question
              ? WORDS[question.type].ask(question, question.notes.length - question.except.length || 1)
              : "All set"}
          </h2>
          {question ? (
            <Slide
              question={question}
              work={workOf(question)}
              items={items}
              onChange={change}
              onPick={() => setIsPicking(true)}
            />
          ) : (
            <ul className="stack-tight" role="list">
              {questions.map((one, index) => {
                const { name } = WORDS[one.type];
                const out = one.except.length;
                return (
                  <li key={index} className="row line-end">
                    <p>
                      <strong>{name}</strong>
                      <span className="quiet"> · {saidOf(one, workOf(one))}</span>
                      {!one.isAnswered && <span className="small quiet"> · Best guess</span>}
                      {out > 0 && <span className="small quiet"> · {out} left out of this answer</span>}
                    </p>
                    <Button
                      icon="edit"
                      iconOnly={`Change ${name.toLowerCase()}: ${saidOf(one, workOf(one))}`}
                      data-tip="Change"
                      onClick={() => go(index)}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
      <div className="import-bar row" role="group" aria-label="Questions">
        <Button
          icon="back"
          iconOnly="Previous question"
          data-tip="Previous"
          disabled={at === 0 || isInert}
          onClick={() => go(at - 1)}
        />
        <span className="ask-dots" aria-hidden="true">
          {questions.map((one, index) => (
            <i key={index} data-on={index === at || undefined} data-done={one.isAnswered || undefined} />
          ))}
        </span>
        <Button kind="primary" disabled={isInert} onClick={next}>
          {!question ? done : at === questions.length - 1 ? "Done" : "Next"}
        </Button>
        {state}
      </div>
      <BookPicker
        title="Where are these from?"
        open={isPicking}
        single
        picked={question?.book ? [question.book] : []}
        first={question && !question.book ? workOf(question)?.title : undefined}
        onClose={() => setIsPicking(false)}
        onPick={([book]) => {
          const { id, title, author, medium } = book!;
          change({ answer: "other", book: { id, title, author, medium } });
        }}
      />
    </div>
  );
}

interface SlideProps {
  question: Question;
  work: AskedWork | null;
  items: ReadonlyMap<string, AskedItem>;
  onChange: (part: Partial<Question>) => void;
  onPick: () => void;
}
function Slide({ question, work, items, onChange, onPick }: SlideProps) {
  const { type, answer, notes, except, book } = question;
  const { answers, unit } = WORDS[type];
  const isOut = new Set(except);
  const shown = answer === "other" && book ? { ...book, kind: null } : work;
  return (
    <>
      {type === "work" && shown && answer !== "none" && (
        <div className="row ask-work">
          <BookCover id={shown.id ?? ""} cover={null} crop={null} medium={shown.medium} size="tiny" />
          <p>
            <strong>{shown.title}</strong>
            <span className="small quiet">
              {[shown.author, kindName(shown.medium, shown.kind)].filter(Boolean).join(" · ")}
            </span>
          </p>
          {answer === "other" && (
            <Button
              icon="edit"
              iconOnly="Choose another one"
              data-tip="Choose another one"
              onClick={onPick}
            />
          )}
        </div>
      )}
      <fieldset className="field drawn-choice">
        <legend className="visually-hidden">Your answer</legend>
        <div className="card-choice ask-answers">
          {answers.map(([value, label]) => (
            <label key={value} className="card-choice-option">
              <input
                className="drawn-input"
                type="radio"
                name="ask-answer"
                value={value}
                checked={answer === value}
                onChange={() => onChange({ answer: value })}
              />
              <strong>{label}</strong>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="stack-tight">
        <p id="ask-hint" className="small quiet">
          {notes.length === 1
            ? `Your answer is about this ${unit}.`
            : `Your answer covers every ticked ${unit}. Untick any that don’t belong.`}
        </p>
        <ul className="ask-items" role="list" aria-label="What this is about">
          {notes.map((id) => {
            const item = items.get(id);
            if (!item) return null;
            const words = (
              <span>
                {item.above && <span className="small quiet ask-above">{item.above}</span>}
                <span className={item.isQuote ? "serif import-words" : "import-words"}>{item.text}</span>
                {type === "unmarked" &&
                  item.sample?.map((line, index) => (
                    <span key={index} className="small quiet ask-above">
                      {line}
                    </span>
                  ))}
              </span>
            );
            return (
              <li key={id}>
                {notes.length === 1 ? (
                  <p>{words}</p>
                ) : (
                  <label>
                    <input
                      type="checkbox"
                      checked={!isOut.has(id)}
                      onChange={(event) =>
                        onChange({
                          except: event.target.checked ? except.filter((one) => one !== id) : [...except, id],
                        })
                      }
                    />
                    {words}
                  </label>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
