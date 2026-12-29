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
  /** Only the latest move takes focus. One still waiting for a frame would otherwise get there first. */
  const latestMove = useRef(0);
  const moveTo = (find: () => HTMLElement | null | undefined) => {
    const move = ++latestMove.current;
    rescueFocus(() => (move === latestMove.current ? find() : null));
  };
  const toQuestion = () => moveTo(() => section.current?.querySelector<HTMLElement>("[data-question]"));
  // The foot of a window holds the buttons that begin something here.
  const isInWindow = useWindow() !== null;
  const toWrite = () =>
    moveTo(() => {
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
                else moveTo(() => section.current?.querySelector("button"));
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
                iconOnly="Another sentence"
                onClick={() => setAsked(challenge({ texts: material().texts }, MAX_CLAIM, asked))}
              />
            )}
            <Button
              icon="reflect"
              iconOnly="Write your answer"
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
                  setNotice("Reflection saved.");
                  if (!another) toWrite();
                }}
              />
            )}
            {!from && reflections.length === 0 && (
              <p className="empty quiet">No reflections yet. Write one from any essay, subject or note.</p>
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
      await onChanged("Reflection deleted.");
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
          await onChanged("Reflection updated.");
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
          iconOnly={`Edit reflection, ${shownDay(item.createdAt)}`}
          data-tip="Edit"
          onClick={() => setEditing(true)}
        />
        <Button
          icon="trash"
          iconOnly={`Delete reflection, ${shownDay(item.createdAt)}`}
          data-tip="Delete"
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
              ? "The quote you looked at"
              : `${item.evidence.length} quotes you looked at`}
          </summary>
          <ul className="stack-tight">
            {item.evidence.map((part) => (
              <li key={part.id}>
                <blockquote className="serif prose">{part.text}</blockquote>
                <p className="small quiet">
                  {part.source || "Source not recorded"}{" "}
                  {part.noteId ? (
                    <Link href={`/notes/${part.noteId}`}>Open the quote</Link>
                  ) : (
                    "This quote was deleted or is in Trash. You’ll still see the copy here."
                  )}
                  {part.changed && " The quote has been edited since."}
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}
      {showOrigin && item.from && (
        <p className="small">
          Started from <Link href={`${ADDRESS[item.from.kind]}/${item.from.id}`}>{item.from.title}</Link>
        </p>
      )}
      {item.artifacts.length > 0 && (
        <p className="small quiet">
          Artifact found: {item.artifacts.join(", ")}. <Link href="/journal">Open the Field Journal</Link>
        </p>
      )}
      {item.correctedAt && <p className="small quiet">Edited {shownDay(item.correctedAt)}</p>}
      {error && <Message tone="bad">{error}</Message>}
      <Confirm
        title="Delete this reflection?"
        open={removing}
        action="Delete"
        onClose={() => setRemoving(false)}
        onConfirm={() => void remove()}
      >
        <p>
          This permanently deletes the reflection and the quotes copied into it. Your notes and essays won’t
          change.
        </p>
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
      <Field label="The idea (required)" hint="For example “Breaking a promise is always disloyal.”">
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
      aria-label="Edit"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void save();
      }}
    >
      <p className="small quiet">
        You’re editing the reflection from {shownDay(item.createdAt)}. Changed your mind? Write a new one to
        keep both.
      </p>
      {draft.outdated && (
        <Message tone="warn">
          <p>This was also edited in another tab. Saving will replace that version:</p>
          <p className="serif prose">{item.claim}</p>
          <p className="prose">{item.text}</p>
        </Message>
      )}
      <Words {...draft.value} onChange={(change) => !busy && draft.set(change)} />
      {error && (
        <Message tone="bad">
          <p>{error} Your changes are still here.</p>
          {stale && (
            <Button onClick={() => void onReload().then(() => setError(null))}>
              Load the latest, keep my changes
            </Button>
          )}
        </Message>
      )}
      <div className="row">
        <Button type="submit" kind="primary" busy={busy}>
          Save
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
          Your saved reflection won’t change.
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
          <Message>You already started this reflection. Save or discard it before you start another.</Message>
        )}
        <Words claim={value.claim} text={value.text} onChange={set} describedBy={question}>
          <section className="stack-tight" aria-label="A question to think about">
            <div className="row line-end" ref={asking}>
              <div aria-live="polite" id={question}>
                {value.question ? (
                  <p className="serif">{value.question}</p>
                ) : (
                  <p className="small quiet">Not sure where to start?</p>
                )}
              </div>
              <Button
                icon={value.question ? "random" : "challenge"}
                iconOnly={value.question ? "Try another question" : "Get a question"}
                onClick={() => set({ question: nextChallenge(value.question) })}
              />
              {value.question && (
                <Button
                  icon="close"
                  iconOnly="Remove the question"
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
          legend="What do you think now?"
          name="decision"
          value={value.decision}
          onChange={(decision) => set({ decision })}
          options={[{ value: "", label: "I’m not sure yet" }, ...DECISIONS]}
        />
        <section className="stack-tight" aria-label="Evidence">
          <div className="row line-end" ref={add}>
            <h3>Quotes to consider</h3>
            {value.evidence.length < MAX_EVIDENCE && (
              <Button icon="quote" iconOnly="Add a quote" onClick={() => setPicking(true)} />
            )}
          </div>
          <p className="small quiet">Add quotes that agree and quotes that don’t.</p>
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
        {error && <Message tone="bad">{error} Your changes are still here.</Message>}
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
            You haven’t saved it, and you can’t undo this.
          </DiscardButton>
          <span className="small quiet" role="status">
            {draft.dirty ? "Unsaved changes" : ""}
          </span>
        </div>
      </form>
      <Dialog title="Add a quote" open={picking} onClose={() => setPicking(false)}>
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
  note: [{ value: "note", label: "Quotes linked to this note", empty: "No quotes linked to this note yet." }],
  subject: [
    {
      value: "subject",
      label: "Quotes linked to this subject",
      empty: "No quotes linked to this subject yet.",
    },
  ],
  essay: [
    { value: "links", label: "Quotes linked to this essay", empty: "No quotes linked to this essay yet." },
    {
      value: "books",
      label: "Works in this essay",
      empty: "You haven’t saved any quotes from the works in this essay.",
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
        <SearchBox label="Search your quotes" value={search} onChange={setSearch} />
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
        what="quotes"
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
                ? `${query ? "No matching quotes here." : chosen.empty} Try All quotes instead.`
                : query
                  ? "No quotes found. Try different words."
                  : "You don’t have any quotes yet."}
            </p>
          )
        }
      </Paged>
    </>
  );
}
