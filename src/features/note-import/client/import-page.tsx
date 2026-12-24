"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import { type AnswerSettings, canAnswer, providerLabel } from "@/features/answers/shared/answers";
import { PageHeader } from "@/features/help/client/page-header";
import { AddBook } from "@/features/library/client/add-book";
import { BookPicker, type PickedBook } from "@/features/library/client/book-picker";
import { wordsFor } from "@/features/library/shared/media";
import { api, ApiError, messageOf } from "@/ui/api";
import { Button, Field, Message } from "@/ui/controls";
import { Fold } from "@/ui/fold";
import { rescueFocus } from "@/ui/rescue-focus";
import { useDraft } from "@/ui/use-draft";
import { useResource } from "@/ui/use-resource";
import { type AddInput, type Proposal } from "../shared/import";
import { ReviewNotes } from "./review-notes";

interface Work {
  text: string;
  /** What the notes are from, when the reader says so before they are sorted. */
  book: PickedBook | null;
  proposal: Proposal | null;
  /** What was sent to be added, until the server says what became of it. */
  sent: AddInput | null;
}
const EMPTY: Work = { text: "", book: null, proposal: null, sent: null };
const count = (total: number) => `${total} ${total === 1 ? "Note" : "Notes"}`;

/** Paste notes, check what they became, and add them. The review stays in this tab until it is added or dropped. */
export function NoteImportPage() {
  const draft = useDraft<Work>("note-import", EMPTY);
  const { text, book, proposal, sent } = draft.value;
  const [added, setAdded] = useState<string[] | null>(null);
  const last = useRef<PickedBook | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const stage = added ? "done" : proposal ? "review" : "paste";
  const before = useRef(stage);
  useEffect(() => {
    // The button that led here is gone.
    if (before.current !== stage) heading.current?.focus();
    before.current = stage;
  }, [stage]);
  const title = {
    paste: "Import notes",
    review: "Review your notes",
    done: `${count(added?.length ?? 0)} added`,
  }[stage];
  const add = async (next: AddInput) => {
    // After a lost reply the same request goes again. Changes made since could miss what is already saved.
    const input = sent ?? next;
    draft.set({ sent: input });
    try {
      await api("POST", "/note-import", input);
    } catch (reason) {
      const status = reason instanceof ApiError ? reason.status : 0;
      // Without an answer from the server, nobody knows yet whether they were saved.
      if (status !== 0 && !(sent && (status === 401 || status === 403 || status >= 500)))
        draft.set({ sent: null });
      throw reason;
    }
    setAdded(input.notes.map(({ id }) => id));
    last.current = book;
    draft.clear();
  };
  return (
    <>
      <PageHeader title={title} icon={iconFor("/notes")} help="notes" back="/notes" headingRef={heading} />
      {added ? (
        <Done
          ids={added}
          onAgain={() => {
            setAdded(null);
            // Long notes come in parts, and the next part is usually from the same book.
            draft.set({ book: last.current });
          }}
        />
      ) : proposal ? (
        <ReviewNotes
          proposal={proposal}
          isSent={sent !== null}
          onChange={(change) =>
            draft.set((now) => ({ proposal: { ...now.proposal!, ...change(now.proposal!) } }))
          }
          onBack={() => draft.set({ proposal: null })}
          onAdd={add}
        />
      ) : (
        <Paste
          text={text}
          book={book}
          onBook={(next) => draft.set({ book: next })}
          onText={(next) => draft.set({ text: next })}
          onSorted={(next) => draft.set({ proposal: next })}
        />
      )}
    </>
  );
}

interface PasteProps {
  text: string;
  book: PickedBook | null;
  onBook: (book: PickedBook | null) => void;
  onText: (text: string) => void;
  onSorted: (proposal: Proposal) => void;
}

function Paste({ text, book, onBook, onText, onSorted }: PasteProps) {
  const { data: settings } = useResource<AnswerSettings>("/answers");
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState<AbortController | null>(null);
  /** A split without a model is done at once and needs no sign that it goes on. */
  const [isAsking, setIsAsking] = useState(false);
  const request = useRef<AbortController | null>(null);
  const form = useRef<HTMLFormElement>(null);
  // Leaving the page stops the model, so it does not write for nobody.
  useEffect(() => () => request.current?.abort(), []);
  const hasModel = settings !== undefined && canAnswer(settings);
  const submit = () => form.current?.querySelector<HTMLElement>("[type=submit]");
  const sort = async (isPlain: boolean) => {
    if (running) return;
    if (!text.trim()) return setError("Paste some notes first.");
    const control = new AbortController();
    request.current = control;
    setRunning(control);
    setIsAsking(!isPlain);
    setError(null);
    try {
      const proposal = await api<Proposal>(
        "POST",
        "/note-import/sort",
        { text, isPlain, bookId: book?.id ?? null },
        control.signal,
      );
      if (!control.signal.aborted) onSorted(proposal);
    } catch (reason) {
      if (!control.signal.aborted) {
        setError(messageOf(reason));
        // The button that started or could stop this is gone.
        rescueFocus(submit);
      }
    } finally {
      setRunning(null);
      setIsAsking(false);
    }
  };
  return (
    <div className="stack import-paste">
      {settings && <Guide hasModel={hasModel} />}
      <Source
        book={book}
        busy={running !== null}
        onChange={(next) => {
          onBook(next);
          setError(null);
        }}
      />
      <form
        ref={form}
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void sort(!hasModel);
        }}
      >
        <Field
          label="Your notes"
          hint="Copy a note from iCloud.com or a page from Google Docs and paste it here."
          error={error}
        >
          {(control) => (
            <textarea
              {...control}
              rows={14}
              readOnly={running !== null}
              value={text}
              onChange={(event) => {
                onText(event.target.value);
                setError(null);
              }}
            />
          )}
        </Field>
        {settings && (
          <p className="small quiet">
            {hasModel
              ? `${providerLabel(settings.provider)} reads your notes and suggests Quotes, Thoughts, works and tags. `
              : "Your notes will be split at empty lines. A model is optional and finds more. "}
            <Link href={hasModel ? "/settings#note-import" : "/settings#answers"}>
              {hasModel ? "Change how it sorts" : "Choose a model"}
            </Link>
          </p>
        )}
        <div className="row">
          <Button type="submit" kind="primary" busy={running !== null || !settings}>
            {running ? "Sorting…" : "Sort my notes"}
          </Button>
          {running && (
            <Button
              onClick={() => {
                running.abort();
                rescueFocus(submit);
              }}
            >
              Stop
            </Button>
          )}
          {error && hasModel && text.trim() && !running && (
            <Button
              onClick={() => {
                void sort(true);
                rescueFocus(submit);
              }}
            >
              Split at empty lines instead
            </Button>
          )}
        </div>
        <p role="status" className="visually-hidden">
          {isAsking &&
            "The model is reading your notes. A long note can take a few minutes. Keep this page open."}
        </p>
        {isAsking && (
          <Waiting
            reader={providerLabel(settings!.provider)}
            lines={text.split("\n").filter((line) => line.trim()).length}
          />
        )}
      </form>
    </div>
  );
}

const WAIT_MS = 1000;
const LONG_S = 60;

/** Shows that the model still works. It reports no progress, so this shows the time and claims no more. */
function Waiting({ reader, lines }: { reader: string; lines: number }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), WAIT_MS);
    return () => clearInterval(timer);
  }, []);
  return (
    // The status line above says this once. A clock that is read out every second would only disturb.
    <div className="panel import-waiting" aria-hidden="true">
      <span className="working" />
      <div>
        <p>
          <strong>
            {reader} is reading {lines.toLocaleString("en")} {lines === 1 ? "line" : "lines"}…
          </strong>{" "}
          <span className="import-clock">
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
          </span>
        </p>
        <p className="small quiet">
          {seconds < LONG_S
            ? "A long note can take a few minutes. Keep this page open."
            : "Still working. Keep this page open, or stop and paste a shorter part."}
        </p>
      </div>
    </div>
  );
}

/** How an import goes. It starts open, and stays folded once the reader folds it. */
function Guide({ hasModel }: { hasModel: boolean }) {
  return (
    <Fold panel id="import-guide" title="How to import notes">
      <ol className="import-steps">
        <li>Choose or add the book, if your notes are from one.</li>
        <li>
          Paste a note or a whole page and choose <strong>Sort my notes</strong>.
        </li>
        <li>Check the Quotes and Thoughts it becomes, then add them. You can undo it right after.</li>
      </ol>
      <div className="grid small">
        <div>
          <h3>Without a model</h3>
          <p>
            Leave an empty line between notes. Start a line with <code>&gt;</code> for a Quote and with{" "}
            <code>#</code> for a chapter. Most other text becomes a Thought.
          </p>
        </div>
        <div>
          <h3>With a model (optional)</h3>
          <p>
            Usually sorts better, and needs no marks. It also finds works and speakers, and suggests tags and
            repairs of scanning mistakes.{" "}
            {hasModel ? (
              <Link href="/settings#note-import">Tell yours how you write</Link>
            ) : (
              <Link href="/settings#answers">Connect a model in Settings</Link>
            )}
          </p>
        </div>
      </div>
    </Fold>
  );
}

/** Say what the notes are from before they are sorted. Its windows hold forms, so they stay outside the paste form. */
function Source({
  book,
  busy,
  onChange,
}: {
  book: PickedBook | null;
  busy: boolean;
  onChange: (book: PickedBook | null) => void;
}) {
  const [open, setOpen] = useState<"pick" | "add" | null>(null);
  const group = useRef<HTMLDivElement>(null);
  return (
    <div ref={group} role="group" aria-labelledby="import-source" className="stack-tight">
      <strong id="import-source">Book (optional)</strong>
      <p role="status" className={book ? undefined : "small quiet"}>
        {book ? (
          <>
            {book.title}
            <span className="small quiet">
              {book.author && ` · ${book.author}`}
              {book.medium !== "book" && ` · ${wordsFor(book.medium).label}`}
            </span>
          </>
        ) : (
          "Choose it here to give every Note its book."
        )}
      </p>
      <div className="row">
        <Button busy={busy} onClick={() => setOpen("pick")}>
          {book ? "Choose another" : "Choose from your library"}
        </Button>
        <Button icon="plus" busy={busy} onClick={() => setOpen("add")}>
          Add a new book
        </Button>
        {book && (
          <Button
            kind="quiet"
            busy={busy}
            onClick={() => {
              onChange(null);
              rescueFocus(() => group.current?.querySelector<HTMLElement>("button"));
            }}
          >
            Remove
          </Button>
        )}
      </div>
      <BookPicker
        title="What are these notes from?"
        open={open === "pick"}
        single
        picked={book ? [book] : []}
        onClose={() => setOpen(null)}
        onPick={([picked]) => onChange(picked!)}
      />
      <AddBook open={open === "add"} onClose={() => setOpen(null)} onAdded={onChange} />
    </div>
  );
}

function Done({ ids, onAgain }: { ids: string[]; onAgain: () => void }) {
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [isUndone, setIsUndone] = useState(false);
  const more = useRef<HTMLAnchorElement>(null);
  const undo = async () => {
    try {
      const { moved } = await api<{ moved: number }>("POST", "/note-import/undo", { ids });
      setIsUndone(true);
      rescueFocus(() => more.current);
      const kept = ids.length - moved;
      const rest = kept
        ? ` ${count(kept)} stayed, because you changed or moved ${kept === 1 ? "it" : "them"}.`
        : "";
      setMessage({
        tone: "good",
        text: `${count(moved)} moved to Trash.${rest} New works stay in your library.`,
      });
    } catch (reason) {
      setMessage({ tone: "bad", text: messageOf(reason) });
    }
  };
  return (
    <div className="stack">
      {message && <Message tone={message.tone}>{message.text}</Message>}
      <div className="row">
        <Link ref={more} className="button" data-kind="primary" href="/notes">
          See your Notes
        </Link>
        <Button onClick={onAgain}>Import more</Button>
        {!isUndone && <Button onClick={() => void undo()}>Undo this import</Button>}
      </div>
    </div>
  );
}
