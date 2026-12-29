"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { sourceLine } from "@/features/notes/client/note-card";
import type { QuoteItem, QuotePage } from "@/features/notes/shared/notes";
import { api, ApiError, messageOf } from "@/ui/api";
import { Button, ChoiceGroup, Confirm, Dialog, DiscardButton, Field, Message, Notice } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { useWindow } from "@/ui/in-window";
import { focusRow, Paged } from "@/ui/paged";
import { shownDay } from "@/features/library/shared/dates";
import { SearchBox } from "@/ui/search-box";
import { inFront, rescueFocus } from "@/ui/rescue-focus";
import { forgetDraft, hasDraft, useDraft } from "@/ui/use-draft";
import {
  type Decision,
  DECISIONS,
  MAX_CLAIM,
  MAX_EVIDENCE,
  type Reflection,
  type ReflectionPage,
} from "../shared/connections";
import { askAgain, type Challenge, challenge, type Material, nextChallenge } from "../shared/challenges";
import { Bearing } from "./bearing";
import { ADDRESS } from "./linked-writing";
import type { Picked } from "./writing-picker";

/** The first field of a new reflection, for a button elsewhere that leads to it. */
export const NEW_REFLECTION = "form[aria-label='New reflection'] textarea";
export const newKey = ({ kind, id }: Picked) => `reflection:new:${kind}:${id}`;

/** What a new reflection begins with. An empty one is a plain reflection. */
export interface Start {
  claim?: string;
  question?: string;
  evidence?: Passage[];
}

interface ReflectionsProps {
  from?: Picked;
  /** Lets the page open the form with words the reader selected. */
  form?: [Start | null, (start: Start | null) => void];
  /** Lets the page ask a question from its own button. */
  asked?: [Challenge | null, (asked: Challenge | null) => void];
  /** The writing on this page that a question can be about. */
  material?: () => Material;
  /** Says whose words the question is about. */
  words?: string;
  /** What a question is for, beside the button that asks one. */
  hint?: string;
}

const NOTHING: Material = { texts: [] };

/**
 * Judgments the reader saved, newest first. Side by side they show how a view changed. Leave out the record to show all
 * of them.
 */
export function Reflections({
  from,
  form,
  asked: askedOutside,
  material = () => NOTHING,
  words,
  hint = "Get a question about this.",
}: ReflectionsProps) {
  const ownAsked = useState<Challenge | null>(null);
  const [asked, setAsked] = askedOutside ?? ownAsked;
  const own = useState<Start | null>(null);
  const [writing, setWriting] = form ?? own;
  const [notice, setNotice] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const section = useRef<HTMLDivElement>(null);
  /** The reflection being saved. Until the answer comes, its form stays, even if other words are challenged. */
  const [saving, setSaving] = useState<Start | null>(null);
  const shown = saving ?? writing;
  const latest = useRef(writing);
  useEffect(() => {
    latest.current = writing;
  });
  // The button that opened this with a form is gone, so focus waits here while the list loads.
  const wasAsked = useRef(writing !== null);
  useEffect(() => {
    if (wasAsked.current) section.current?.focus();
  }, []);
  const toQuestion = () => rescueFocus(() => section.current?.querySelector<HTMLElement>("[data-question]"));
  // The foot of a window holds the buttons that begin something here.
  const isInWindow = useWindow() !== null;
  const toWrite = () =>
    rescueFocus(() => {
      const near = isInWindow ? inFront() : section.current;
      // While a question is open, its own buttons take the place of the one that writes.
      return near?.querySelector<HTMLElement>("[data-write]") ?? near?.querySelector("[data-close-question]");
    });
  return (
    <div className="stack focus-target" ref={section} tabIndex={-1}>
      {!from && <h2 className="visually-hidden">All reflections</h2>}
      {from && !asked && !isInWindow && (
        <div className="row line-end">
          <p className="small quiet">{hint}</p>
          <Button
            icon="challenge"
            iconOnly="Challenge my thinking"
            onClick={() => {
              setAsked(challenge(material(), MAX_CLAIM));
              toQuestion();
            }}
          />
        </div>
      )}
      {asked && (
        <section className="panel stack-tight challenge" aria-label="A question for you">
          <div className="row line-end">
            <p className="small quiet">
              {asked.passage
                ? (words ?? (asked.chosen ? "You selected" : "You wrote"))
                : "A question for you"}
            </p>
            <Button
              icon="close"
              iconOnly="Close this question"
              data-close-question
              onClick={() => {
                setAsked(null);
                if (isInWindow) toWrite();
                else rescueFocus(() => section.current?.querySelector("button"));
              }}
            />
          </div>
          <div className="stack-tight focus-target" tabIndex={-1} data-question aria-live="polite">
            {asked.passage && (
              <blockquote className="serif clamp" dir="auto">
                {asked.passage}
              </blockquote>
            )}
            <p className="serif challenge-question">{asked.question}</p>
          </div>
          <div className="card-tools">
            <Button icon="random" iconOnly="Another question" onClick={() => setAsked(askAgain(asked))} />
            {asked.passage && (
              <Button
                icon="next"
                iconOnly="Another passage"
                onClick={() => setAsked(challenge({ texts: material().texts }, MAX_CLAIM, asked))}
              />
            )}
            <Button
              icon="reflect"
              iconOnly="Write down what you think"
              onClick={() => {
                setWriting({ claim: asked.passage, question: asked.question });
                setAsked(null);
              }}
            />
            {asked.passage && (
              <Bearing
                key={asked.passage}
                asked={asked}
                essay={from?.kind === "essay" ? from.id : null}
                note={from?.kind === "note" ? from.id : null}
                onQuestion={(question) => setAsked({ ...asked, question })}
              />
            )}
          </div>
        </section>
      )}
      <Notice>{notice}</Notice>
      <Paged<ReflectionPage>
        path={`/reflections${from ? `?kind=${from.kind}&id=${from.id}` : ""}`}
        what="reflections"
        line={
          from &&
          ((count) => (
            <div className="row line-end">
              {count}
              {!shown && !isInWindow && !asked && (
                <Button
                  icon="reflect"
                  iconOnly={hasDraft(newKey(from)) ? "Continue your reflection" : "Write a reflection"}
                  data-write
                  onClick={() => setWriting({})}
                />
              )}
            </div>
          ))
        }
      >
        {({ reflections }, { reload }, first) => (
          <>
            {reflections.length > 0 && (
              <ul className="grid focus-target" tabIndex={-1} aria-label="Reflections" ref={list}>
                {reflections.map((item, position) => (
                  <li key={item.id} className="card">
                    <ReflectionCard
                      item={item}
                      showOrigin={!from}
                      onChanged={async (text) => {
                        await reload();
                        setNotice(text);
                      }}
                      onRemoved={() => focusRow(list.current, position)}
                      onReload={reload}
                    />
                  </li>
                ))}
              </ul>
            )}
            {from && shown && (
              <NewReflection
                // Challenging other words opens the form again. A draft already begun is kept.
                key={`${shown.evidence?.[0]?.id}:${shown.claim}`}
                from={from}
                start={shown}
                onSaving={setSaving}
                onFailed={() => {
                  // Back to this form, so the reader sees why it was not saved.
                  setWriting(shown);
                  setSaving(null);
                }}
                onClose={() => {
                  setWriting(null);
                  toWrite();
                }}
                onSaved={async () => {
                  // Closed meanwhile, there is no other form to stay in.
                  const another = latest.current !== null && latest.current !== shown;
                  if (!another) setWriting(null);
                  setSaving(null);
                  await first();
                  setNotice("Reflection saved with today’s date.");
                  if (!another) toWrite();
                }}
              />
            )}
            {!from && reflections.length === 0 && (
              <p className="empty quiet">Reflections you write on an essay, subject or Note appear here.</p>
            )}
          </>
        )}
      </Paged>
    </div>
  );
}

interface CardProps {
  item: Reflection;
  showOrigin: boolean;
  onChanged: (notice: string) => Promise<void>;
  onRemoved: () => void;
  onReload: () => Promise<void>;
}

function ReflectionCard({ item, showOrigin, onChanged, onRemoved, onReload }: CardProps) {
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    try {
      await api("DELETE", `/reflections/${item.id}`);
      await onChanged("Reflection removed. Your Notes and essays are unchanged.");
      forgetDraft(`reflection:${item.id}`);
      onRemoved();
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  const card = useRef<HTMLDivElement>(null);
  const toCorrect = () => rescueFocus(() => card.current?.querySelector<HTMLElement>("[data-correct]"));
  const decision = DECISIONS.find((option) => option.value === item.decision);
  if (editing) {
    return (
      <Correct
        item={item}
        onReload={onReload}
        onClose={() => {
          setEditing(false);
          toCorrect();
        }}
        onSaved={async () => {
          setEditing(false);
          toCorrect();
          await onChanged("Wording corrected. The date of the reflection stays the same.");
        }}
      />
    );
  }
  return (
    <div className="stack-tight" ref={card}>
      <div className="row line-end">
        <h3>
          <time dateTime={item.createdAt}>{shownDay(item.createdAt)}</time>
        </h3>
        <Button
          data-correct
          icon="edit"
          iconOnly={`Correct wording, ${shownDay(item.createdAt)}`}
          data-tip="Correct wording"
          onClick={() => setEditing(true)}
        />
        <Button
          icon="trash"
          iconOnly={`Remove reflection, ${shownDay(item.createdAt)}`}
          data-tip="Remove"
          onClick={() => setRemoving(true)}
        />
      </div>
      <p className="serif prose" dir="auto">
        {item.claim}
      </p>
      {item.question && <p className="small prose">{item.question}</p>}
      {decision && (
        <p>
          <span className="badge">{decision.label}</span>
        </p>
      )}
      <p className="prose" dir="auto">
        {item.text}
      </p>
      {item.evidence.length > 0 && (
        <details>
          <summary>
            {item.evidence.length === 1
              ? "The passage you weighed"
              : `${item.evidence.length} passages you weighed`}
          </summary>
          <ul className="stack-tight">
            {item.evidence.map((part) => (
              <li key={part.id}>
                <blockquote className="serif prose">{part.text}</blockquote>
                <p className="small quiet">
                  {part.source || "Source not recorded"}{" "}
                  {part.noteId ? (
                    <Link href={`/notes/${part.noteId}`}>Open the Quote</Link>
                  ) : (
                    "The Quote is in Trash or deleted. These copied words stay."
                  )}
                  {part.changed && " The Quote has changed since."}
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}
      {showOrigin && item.from && (
        <p className="small">
          Began from <Link href={`${ADDRESS[item.from.kind]}/${item.from.id}`}>{item.from.title}</Link>
        </p>
      )}
      {item.artifacts.length > 0 && (
        <p className="small quiet">
          Artifact found: {item.artifacts.join(", ")}. <Link href="/journal">Open the Field Journal</Link>
        </p>
      )}
      {item.correctedAt && <p className="small quiet">Wording corrected {shownDay(item.correctedAt)}</p>}
      {error && <Message tone="bad">{error}</Message>}
      <Confirm
        title="Remove this reflection?"
        open={removing}
        action="Remove"
        onClose={() => setRemoving(false)}
        onConfirm={() => void remove()}
      >
        <p>Its words and the passages copied with it go for good. Your Notes and essays stay.</p>
      </Confirm>
    </div>
  );
}

interface WordsProps {
  /** A question shown between the claim and the answer. */
  children?: ReactNode;
  describedBy?: string;
  claim: string;
  text: string;
  onChange: (change: { claim?: string; text?: string }) => void;
}

/** The form replaces the button that opened it, so it starts at the claim. */
function Words({ claim, text, onChange, describedBy, children }: WordsProps) {
  const start = useRef<HTMLDivElement>(null);
  useEffect(() => start.current?.querySelector("textarea")?.focus(), []);
  return (
    <div className="stack" ref={start}>
      <Field label="The claim (required)" hint="For example “Breaking a promise always shows disloyalty.”">
        {(control) => (
          <textarea
            {...control}
            required
            dir="auto"
            rows={2}
            maxLength={MAX_CLAIM}
            value={claim}
            onChange={(event) => onChange({ claim: event.target.value })}
          />
        )}
      </Field>
      {children}
      <Field label="What you think (required)">
        {(control) => (
          <textarea
            {...control}
            aria-describedby={describedBy}
            required
            dir="auto"
            maxLength={50_000}
            value={text}
            onChange={(event) => onChange({ text: event.target.value })}
          />
        )}
      </Field>
    </div>
  );
}

interface CorrectProps {
  item: Reflection;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onReload: () => Promise<void>;
}

function Correct({ item, onClose, onSaved, onReload }: CorrectProps) {
  const draft = useDraft(`reflection:${item.id}`, { claim: item.claim, text: item.text });
  const [busy, setBusy] = useState(false);
  useEntered({ busy });
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("PATCH", `/reflections/${item.id}`, { ...draft.value, baseRevision: item.revision });
      draft.clear();
      await onSaved();
    } catch (reason) {
      setStale(reason instanceof ApiError && reason.code === "stale_revision");
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  return (
    <form
      className="stack"
      aria-label="Correct wording"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void save();
      }}
    >
      <p className="small quiet">
        This fixes the words you saved on {shownDay(item.createdAt)}. If you changed your mind, write a new
        reflection, so both stay.
      </p>
      {draft.outdated && (
        <Message tone="warn">
          <p>These words were also corrected somewhere else. Saving replaces this newer version:</p>
          <p className="serif prose">{item.claim}</p>
          <p className="prose">{item.text}</p>
        </Message>
      )}
      <Words {...draft.value} onChange={(change) => !busy && draft.set(change)} />
      {error && (
        <Message tone="bad">
          <p>{error} What you typed is still here.</p>
          {stale && (
            <Button onClick={() => void onReload().then(() => setError(null))}>Load the newer version</Button>
          )}
        </Message>
      )}
      <div className="row">
        <Button type="submit" kind="primary" busy={busy}>
          Save correction
        </Button>
        <DiscardButton
          dirty={draft.dirty}
          label="Cancel"
          idle="Cancel"
          busy={busy}
          onDiscard={() => {
            draft.clear();
            onClose();
          }}
        >
          The saved reflection stays as it was.
        </DiscardButton>
      </div>
    </form>
  );
}

export type Passage = Pick<QuoteItem, "id" | "noteId" | "start" | "end" | "text">;

interface NewReflectionProps {
  from: Picked;
  start: Start;
  onClose: () => void;
  onSaving: (start: Start) => void;
  onFailed: () => void;
  onSaved: () => Promise<void>;
}

const EMPTY = {
  claim: "",
  question: "",
  text: "",
  decision: "" as Decision | "",
  evidence: [] as Passage[],
  id: "",
};

function NewReflection({ from, start, onClose, onSaving, onFailed, onSaved }: NewReflectionProps) {
  const draft = useDraft(newKey(from), EMPTY);
  // Words that came from elsewhere become a draft with the first change, so closing an untouched form leaves nothing.
  const [touched, setTouched] = useState(draft.dirty);
  const value = touched ? draft.value : { ...EMPTY, ...start };
  /** An earlier draft stays until the reader saves or discards it. */
  const isEarlier =
    draft.restored && Boolean(start.claim || start.evidence) && draft.value.claim !== start.claim;
  const [busy, setBusy] = useState(false);
  useEntered({ busy });
  const [picking, setPicking] = useState(false);
  const evidence = useRef<HTMLUListElement>(null);
  const add = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  // Other words make another reflection, so they need another ID.
  const set = (change: Partial<typeof EMPTY>) => {
    if (busy) return;
    draft.set({ ...value, ...change, id: "" });
    setTouched(true);
  };
  const save = async () => {
    setBusy(true);
    onSaving(start);
    setError(null);
    try {
      const id = value.id || crypto.randomUUID();
      draft.set({ ...value, id });
      setTouched(true);
      await api("POST", "/reflections", {
        id,
        claim: value.claim,
        question: value.question,
        text: value.text,
        decision: value.decision || null,
        from,
        evidence: value.evidence.map(({ noteId, start, end, text }) => ({ noteId, start, end, words: text })),
      });
      draft.clear();
      await onSaved();
    } catch (reason) {
      setError(messageOf(reason));
      onFailed();
    }
    // Also after a save, because the form stays when the reader began another one meanwhile.
    setBusy(false);
  };
  const asking = useRef<HTMLDivElement>(null);
  const question = useId();
  return (
    <>
      <form
        className="panel stack"
        aria-label="New reflection"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void save();
        }}
      >
        {isEarlier && (
          <Message>
            You began this reflection earlier. Save or discard it first, then challenge the new words.
          </Message>
        )}
        <Words claim={value.claim} text={value.text} onChange={set} describedBy={question}>
          <section className="stack-tight" aria-label="A question about the claim">
            <div className="row line-end" ref={asking}>
              <div aria-live="polite" id={question}>
                {value.question ? (
                  <p className="serif">{value.question}</p>
                ) : (
                  <p className="small quiet">A question can help you weigh it.</p>
                )}
              </div>
              <Button
                icon={value.question ? "random" : "challenge"}
                iconOnly={value.question ? "Ask another question" : "Add a question about the claim"}
                onClick={() => set({ question: nextChallenge(value.question) })}
              />
              {value.question && (
                <Button
                  icon="close"
                  iconOnly="Leave the question out"
                  onClick={() => {
                    set({ question: "" });
                    rescueFocus(() => asking.current?.querySelector("button"));
                  }}
                />
              )}
            </div>
          </section>
        </Words>
        <ChoiceGroup<Decision | "">
          legend="Where that leaves the claim"
          name="decision"
          value={value.decision}
          onChange={(decision) => set({ decision })}
          options={[{ value: "", label: "Leave it open" }, ...DECISIONS]}
        />
        <section className="stack-tight" aria-label="Evidence">
          <div className="row line-end" ref={add}>
            <h3>Passages to weigh</h3>
            {value.evidence.length < MAX_EVIDENCE && (
              <Button icon="quote" iconOnly="Add a Quote" onClick={() => setPicking(true)} />
            )}
          </div>
          <p className="small quiet">
            Add passages that support the claim and passages that do not. You decide what they show.
          </p>
          {value.evidence.length > 0 && (
            <ul className="stack-tight" ref={evidence}>
              {value.evidence.map((part, position) => (
                <li key={part.id} className="row line-end">
                  <q className="serif clamp">{part.text}</q>
                  <Button
                    icon="close"
                    iconOnly={`Leave out: ${part.text.slice(0, 60)}`}
                    data-tip="Leave out"
                    onClick={() => {
                      set({ evidence: value.evidence.filter((other) => other.id !== part.id) });
                      if (value.evidence.length > 1) focusRow(evidence.current, position);
                      else rescueFocus(() => add.current?.querySelector("button"));
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
        {error && <Message tone="bad">{error} What you typed is still here.</Message>}
        <div className="row">
          <Button type="submit" kind="primary" busy={busy}>
            Save reflection
          </Button>
          {/* Closing keeps what was typed, in case it was a mistake. */}
          <Button onClick={onClose}>Close</Button>
          <DiscardButton
            dirty={draft.dirty}
            label="Discard reflection"
            busy={busy}
            onDiscard={() => {
              draft.clear();
              onClose();
            }}
          >
            It has not been saved. This cannot be undone.
          </DiscardButton>
          <span className="small quiet" role="status">
            {draft.dirty ? "Not saved yet" : ""}
          </span>
        </div>
      </form>
      <Dialog title="Add a Quote" open={picking} onClose={() => setPicking(false)}>
        <QuotePicker
          from={from}
          onPick={({ id, noteId, start, end, text }) => {
            // Choosing a Quote again brings in its current words.
            const others = value.evidence.filter((part) => part.id !== id);
            set({ evidence: [...others, { id, noteId, start, end, text }] });
            setPicking(false);
          }}
        />
      </Dialog>
    </>
  );
}

/** Places to look, narrowest first. Looking wider is always the reader's choice. */
const PLACES: Record<Picked["kind"], { value: string; label: string; empty: string }[]> = {
  note: [
    { value: "note", label: "Quotes linked to this Note", empty: "No Quote is linked to this Note yet." },
  ],
  subject: [
    {
      value: "subject",
      label: "Quotes linked to this subject",
      empty: "No Quote is linked to this subject yet.",
    },
  ],
  essay: [
    { value: "links", label: "Quotes linked to this essay", empty: "No Quote is linked to this essay yet." },
    {
      value: "books",
      label: "Works in this essay",
      empty: "No saved Quote comes from this essay’s works yet.",
    },
  ],
};
const scopeOf = ({ kind, id }: Picked, place: string): Record<string, string> =>
  !place ? {} : kind === "essay" ? { essay: id, from: place } : { [kind]: id };

function QuotePicker({ from, onPick }: { from: Picked; onPick: (quote: QuoteItem) => void }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  useEntered({ dirty: false });
  const places = PLACES[from.kind];
  const [place, setPlace] = useState(places[0]!.value);
  const chosen = places.find((option) => option.value === place);
  return (
    <>
      <form
        className="row row-end"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(search);
        }}
      >
        <SearchBox label="Search your Quotes" value={search} onChange={setSearch} />
      </form>
      <Field label="Look in">
        {(control) => (
          <select {...control} value={place} onChange={(event) => setPlace(event.target.value)}>
            {places.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
            <option value="">All quotes</option>
          </select>
        )}
      </Field>
      <Paged<QuotePage>
        path={`/quotes?${new URLSearchParams({ q: query, ...scopeOf(from, place) })}`}
        what="Quotes"
      >
        {({ quotes }) =>
          quotes.length ? (
            <ul className="stack-tight">
              {quotes.map((quote) => (
                <li key={quote.id}>
                  <Button className="button-wide" onClick={() => onPick(quote)}>
                    <span className="clamp">
                      {quote.text}{" "}
                      <span className="small quiet">
                        {sourceLine({
                          source: quote.book,
                          attribution: quote.attribution,
                          place: quote.place,
                        })}
                      </span>
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="quiet">
              {chosen
                ? `${query ? "No Quote matches that here." : chosen.empty} Choose All quotes to look further.`
                : query
                  ? "No Quote matches that."
                  : "Save a Quote first. It will appear here."}
            </p>
          )
        }
      </Paged>
    </>
  );
}
