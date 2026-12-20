"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { sourceLine } from "@/features/notes/client/note-card";
import type { QuoteItem, QuotePage } from "@/features/notes/shared/notes";
import { api, ApiError, messageOf } from "@/ui/api";
import { Button, ChoiceGroup, Confirm, Dialog, Field, Message, Notice } from "@/ui/controls";
import { focusRow, Paged } from "@/ui/paged";
import { rescueFocus } from "@/ui/rescue-focus";
import { forgetDraft, hasDraft, useDraft } from "@/ui/use-draft";
import {
  type Decision,
  DECISIONS,
  MAX_EVIDENCE,
  type Reflection,
  type ReflectionPage,
} from "../shared/connections";
import { ADDRESS } from "./linked-writing";
import type { Picked } from "./writing-picker";

export const newKey = ({ kind, id }: Picked) => `reflection:new:${kind}:${id}`;
const day = (at: string) => new Date(at).toLocaleDateString(undefined, { dateStyle: "long" });

/**
 * Judgments the reader saved, newest first. Side by side they show how a view changed. Leave out the record to show all
 * of them.
 */
export function Reflections({ from }: { from?: Picked }) {
  const [writing, setWriting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const section = useRef<HTMLDivElement>(null);
  const toWrite = () => rescueFocus(() => section.current?.querySelector<HTMLElement>("[data-write]"));
  return (
    <div className="stack" ref={section}>
      {!from && <h2 className="visually-hidden">All reflections</h2>}
      <p className="small quiet">
        A reflection keeps what you thought on one day, with the words it rests on. Nothing is saved here
        unless you choose to.
      </p>
      <Notice>{notice}</Notice>
      <Paged<ReflectionPage>
        path={`/reflections${from ? `?kind=${from.kind}&id=${from.id}` : ""}`}
        what="reflections"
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
            {from && !writing && (
              <div>
                <Button icon="plus" data-write onClick={() => setWriting(true)}>
                  {hasDraft(newKey(from)) ? "Continue your reflection" : "Write a reflection"}
                </Button>
              </div>
            )}
            {from && writing && (
              <NewReflection
                from={from}
                onClose={() => {
                  setWriting(false);
                  toWrite();
                }}
                onSaved={async () => {
                  setWriting(false);
                  await first();
                  setNotice("Reflection saved with today’s date.");
                  toWrite();
                }}
              />
            )}
            {!from && reflections.length === 0 && (
              <p className="empty quiet">Reflections you write on a subject or Note appear here.</p>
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
      <h3>
        <time dateTime={item.createdAt}>{day(item.createdAt)}</time>
      </h3>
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
              ? "The words it rests on"
              : `${item.evidence.length} passages it rests on`}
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
      {item.correctedAt && <p className="small quiet">Wording corrected {day(item.correctedAt)}</p>}
      {error && <Message tone="bad">{error}</Message>}
      <div className="row">
        <Button
          data-correct
          aria-label={`Correct wording, ${day(item.createdAt)}`}
          onClick={() => setEditing(true)}
        >
          Correct wording
        </Button>
        <Button aria-label={`Remove reflection, ${day(item.createdAt)}`} onClick={() => setRemoving(true)}>
          Remove
        </Button>
      </div>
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
  claim: string;
  text: string;
  onChange: (change: { claim?: string; text?: string }) => void;
}

/** The form replaces the button that opened it, so it starts at the claim. */
function Words({ claim, text, onChange }: WordsProps) {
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
            maxLength={2000}
            value={claim}
            onChange={(event) => onChange({ claim: event.target.value })}
          />
        )}
      </Field>
      <Field label="What you think (required)">
        {(control) => (
          <textarea
            {...control}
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
        This fixes the words you saved on {day(item.createdAt)}. If you changed your mind, write a new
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
        <Button
          onClick={() => {
            draft.clear();
            onClose();
          }}
        >
          {draft.dirty ? "Discard" : "Cancel"}
        </Button>
      </div>
    </form>
  );
}

type Passage = Pick<QuoteItem, "id" | "noteId" | "start" | "end" | "text">;

interface NewReflectionProps {
  from: Picked;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

function NewReflection({ from, onClose, onSaved }: NewReflectionProps) {
  const draft = useDraft(newKey(from), {
    claim: "",
    text: "",
    decision: "" as Decision | "",
    evidence: [] as Passage[],
    id: "",
  });
  const { value } = draft;
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const evidence = useRef<HTMLUListElement>(null);
  const add = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  // Other words make another reflection, so they need another ID.
  const set: typeof draft.set = (change) => !busy && draft.set({ ...change, id: "" });
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const id = value.id || crypto.randomUUID();
      draft.set({ id });
      await api("POST", "/reflections", {
        id,
        claim: value.claim,
        text: value.text,
        decision: value.decision || null,
        from,
        evidence: value.evidence.map(({ noteId, start, end, text }) => ({ noteId, start, end, words: text })),
      });
      draft.clear();
      await onSaved();
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };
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
        <Words claim={value.claim} text={value.text} onChange={set} />
        <ChoiceGroup<Decision | "">
          legend="Where that leaves the claim"
          name="decision"
          value={value.decision}
          onChange={(decision) => set({ decision })}
          options={[{ value: "", label: "Leave it open" }, ...DECISIONS]}
        />
        <section className="stack-tight" aria-label="Evidence">
          <h3>The words it rests on</h3>
          {value.evidence.length > 0 && (
            <ul className="stack-tight" ref={evidence}>
              {value.evidence.map((part, position) => (
                <li key={part.id} className="row row-between">
                  <q className="serif clamp">{part.text}</q>
                  <Button
                    aria-label={`Leave out: ${part.text.slice(0, 60)}`}
                    onClick={() => {
                      set({ evidence: value.evidence.filter((other) => other.id !== part.id) });
                      if (value.evidence.length > 1) focusRow(evidence.current, position);
                      else rescueFocus(() => add.current?.querySelector("button"));
                    }}
                  >
                    Leave out
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {value.evidence.length < MAX_EVIDENCE && (
            <div ref={add}>
              <Button icon="quote" onClick={() => setPicking(true)}>
                Add a Quote
              </Button>
            </div>
          )}
        </section>
        {error && <Message tone="bad">{error} What you typed is still here.</Message>}
        <div className="row">
          <Button type="submit" kind="primary" busy={busy}>
            Save reflection
          </Button>
          {/* Closing keeps what was typed, in case it was a mistake. */}
          <Button onClick={onClose}>Close</Button>
          {draft.dirty && <Button onClick={() => setDiscarding(true)}>Discard reflection</Button>}
          <span className="small quiet" role="status">
            {draft.dirty ? "Not saved yet" : ""}
          </span>
        </div>
      </form>
      <Confirm
        title="Discard this reflection?"
        open={discarding}
        action="Discard"
        onClose={() => setDiscarding(false)}
        onConfirm={() => {
          draft.clear();
          onClose();
        }}
      >
        <p>It has not been saved. This cannot be undone.</p>
      </Confirm>
      <Dialog title="Add a Quote" open={picking} onClose={() => setPicking(false)}>
        <QuotePicker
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

function QuotePicker({ onPick }: { onPick: (quote: QuoteItem) => void }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  return (
    <>
      <form
        className="row row-end"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(search);
        }}
      >
        <Field label="Find words in your Quotes">
          {(control) => (
            <input
              {...control}
              type="search"
              autoComplete="off"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          )}
        </Field>
        <Button type="submit" icon="search">
          Search
        </Button>
      </form>
      <Paged<QuotePage> path={`/quotes?q=${encodeURIComponent(query)}`} what="Quotes">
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
              {query ? "No Quote matches that." : "Save a Quote first. It will appear here."}
            </p>
          )
        }
      </Paged>
    </>
  );
}
