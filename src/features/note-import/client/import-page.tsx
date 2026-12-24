"use client";

import Link from "next/link";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import { type AnswerSettings, canAnswer, providerLabel } from "@/features/answers/shared/answers";
import { PageHeader } from "@/features/help/client/page-header";
import { AddBook } from "@/features/library/client/add-book";
import { BookPicker, type PickedBook } from "@/features/library/client/book-picker";
import { wordsFor } from "@/features/library/shared/media";
import { api, ApiError, messageOf } from "@/ui/api";
import { Button, Field, Message } from "@/ui/controls";
import { rescueFocus } from "@/ui/rescue-focus";
import { useDraft } from "@/ui/use-draft";
import { Loaded } from "@/ui/loaded";
import { type Resource, useResource } from "@/ui/use-resource";
import { type AddInput, type Proposal } from "../shared/import";
import {
  divide,
  headOf,
  isFromMany,
  MOST_LETTERS,
  MOST_SOURCES,
  nameFrom,
  type PastedSource,
  type SavedSources,
  type SourceName,
} from "../shared/sources";
import { EditSources, lineCount } from "./edit-sources";
import { markedText } from "./pasted";
import { ReviewNotes } from "./review-notes";
import { SourceRun } from "./source-run";

interface Work {
  text: string;
  /** What the notes are from, when the reader says so before they are sorted. */
  book: PickedBook | null;
  proposal: Proposal | null;
  /** What the paste was divided into, when it is from several sources. */
  sources: PastedSource[] | null;
  /** Whether the reader changed that list. */
  isEdited: boolean;
  /** The saved source that the proposal is for. */
  open: string | null;
  /** What was sent to be added, until the server says what became of it. */
  sent: AddInput | null;
}
const EMPTY: Work = {
  text: "",
  book: null,
  proposal: null,
  sources: null,
  isEdited: false,
  open: null,
  sent: null,
};
const count = (total: number) => `${total} ${total === 1 ? "Note" : "Notes"}`;

/** Paste notes, check what they became, and add them. The review stays in this tab until it is added or dropped. */
export function NoteImportPage() {
  const draft = useDraft<Work>("note-import", EMPTY);
  const { text, book, proposal, sources, open, sent } = draft.value;
  const { data: settings } = useResource<AnswerSettings>("/answers");
  const saved = useResource<SavedSources>("/note-import/sources");
  const run = useRun(saved);
  const [namesProblem, setNamesProblem] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const kept = saved.data?.sources ?? [];
  const [added, setAdded] = useState<string[] | null>(null);
  const last = useRef<PickedBook | null>(null);
  /** The reader said that the text is from one work. */
  const isOne = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const stage = added ? "done" : proposal ? "review" : kept.length ? "sources" : sources ? "names" : "paste";
  const before = useRef(stage);
  useEffect(() => {
    // The button that led here is gone.
    if (before.current !== stage && saved.data) heading.current?.focus();
    before.current = stage;
  }, [stage, saved.data]);
  const title = {
    paste: "Import notes",
    names: "Check your sources",
    sources: "Your sources",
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
    if (open) void saved.reload();
  };
  const review = async (id: string) => {
    setOpening(id);
    run.setError(null);
    try {
      draft.set({ proposal: await api<Proposal>("GET", `/note-import/sources/${id}`), open: id });
    } catch (reason) {
      run.setError(messageOf(reason));
      void saved.reload();
    } finally {
      setOpening(null);
    }
  };
  const nextSource = kept.find(({ state, id }) => state === "sorted" && id !== open);
  return (
    <>
      <PageHeader
        title={title}
        icon={iconFor("/notes")}
        help="noteImport"
        back="/notes"
        headingRef={heading}
      />
      {added ? (
        <Done
          ids={added}
          again={
            kept.length ? (nextSource ? "Review the next source" : "Back to your sources") : "Import more"
          }
          onAgain={() => {
            setAdded(null);
            if (kept.length) return nextSource && void review(nextSource.id);
            // Long notes come in parts, and the next part is usually from the same book.
            draft.set({ book: last.current });
          }}
        />
      ) : proposal ? (
        <ReviewNotes
          key={open}
          proposal={proposal}
          isSource={open !== null}
          isSent={sent !== null}
          onChange={(change) =>
            draft.set((now) => ({ proposal: { ...now.proposal!, ...change(now.proposal!) } }))
          }
          onBack={() => draft.set({ proposal: null, open: null })}
          onAdd={(input) => add({ ...input, sourceId: open })}
        />
      ) : kept.length ? (
        <SourceRun
          sources={kept}
          hasModel={settings !== undefined && canAnswer(settings)}
          isRunning={run.isRunning}
          opening={opening}
          error={run.error ?? saved.error}
          onSort={(isPlain) => void run.sort(isPlain)}
          onStop={run.stop}
          onOpen={(id) => void review(id)}
          onDrop={(id) => void run.drop(`/note-import/sources/${id}`)}
          onFinish={() => void run.drop("/note-import/sources")}
        />
      ) : saved.data === undefined ? (
        <Loaded resource={saved} what="your notes">
          {() => null}
        </Loaded>
      ) : sources ? (
        <EditSources
          sources={sources}
          problem={namesProblem}
          isEdited={draft.value.isEdited}
          onChange={(change) => draft.set((now) => ({ sources: change(now.sources!), isEdited: true }))}
          onBack={() => draft.set({ sources: null })}
          onOne={() => {
            isOne.current = true;
            draft.set({ sources: null });
          }}
          onSave={async (coming) => {
            saved.set(
              await api<SavedSources>("POST", "/note-import/sources", {
                sources: coming.map(({ text: words, title: name, person, show, medium, kind }) => ({
                  text: words,
                  title: name,
                  person,
                  show,
                  medium,
                  kind,
                })),
              }),
            );
            draft.clear();
            void run.sort(false);
          }}
        />
      ) : (
        <Paste
          text={text}
          book={book}
          onBook={(next) => draft.set({ book: next })}
          onText={(next) => {
            isOne.current = false;
            draft.set({ text: next });
          }}
          settings={settings}
          isOne={isOne}
          onSources={(next, problem) => {
            setNamesProblem(problem);
            draft.set({ sources: next, isEdited: false });
          }}
          onSorted={(next) => draft.set({ proposal: next })}
        />
      )}
    </>
  );
}

const LOOK_MS = 2000;

/** Sorts what is saved, and shows each source as it is done. Leaving the page stops it. */
function useRun({ set, reload }: Resource<SavedSources>) {
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
      request.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (!isRunning) return;
    const timer = setInterval(() => void reload(), LOOK_MS);
    return () => clearInterval(timer);
  }, [isRunning, reload]);
  const sort = async (isPlain: boolean) => {
    // The reader may have left while the sources were saved.
    if (request.current || !isHere.current) return;
    const control = new AbortController();
    request.current = control;
    setIsRunning(true);
    setError(null);
    try {
      set(await api<SavedSources>("POST", "/note-import/sources/sort", { isPlain }, control.signal));
    } catch (reason) {
      if (!control.signal.aborted) setError(messageOf(reason));
      await reload();
    } finally {
      request.current = null;
      setIsRunning(false);
    }
  };
  const drop = async (path: string) => {
    setError(null);
    try {
      set(await api<SavedSources>("DELETE", path));
    } catch (reason) {
      setError(messageOf(reason));
      await reload();
    }
  };
  return { isRunning, error, setError, sort, drop, stop: () => request.current?.abort() };
}

interface PasteProps {
  settings: AnswerSettings | undefined;
  isOne: RefObject<boolean>;
  onSources: (sources: PastedSource[], problem: string | null) => void;
  text: string;
  book: PickedBook | null;
  onBook: (book: PickedBook | null) => void;
  onText: (text: string) => void;
  onSorted: (proposal: Proposal) => void;
}

function Paste({ text, book, settings, isOne, onBook, onText, onSources, onSorted }: PasteProps) {
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState<AbortController | null>(null);
  /** A split without a model is done at once and needs no sign that it goes on. */
  const [isAsking, setIsAsking] = useState<"notes" | "names" | null>(null);
  const request = useRef<AbortController | null>(null);
  const form = useRef<HTMLFormElement>(null);
  // Leaving the page stops the model, so it does not write for nobody.
  useEffect(() => () => request.current?.abort(), []);
  const hasParts = useMemo(() => divide(text).length > 1, [text]);
  const hasModel = settings !== undefined && canAnswer(settings);
  /** Divide the text and read what each part is from. Without a model, only its first line says that. */
  const findSources = async () => {
    if (running) return;
    const parts = divide(text);
    if (text.length > MOST_LETTERS || parts.length > MOST_SOURCES) {
      return setError(
        `Paste up to ${MOST_LETTERS.toLocaleString("en")} letters and ${MOST_SOURCES} sources at once.`,
      );
    }
    const control = new AbortController();
    request.current = control;
    setRunning(control);
    setError(null);
    let names = parts.map(nameFrom);
    let problem: string | null = null;
    if (hasModel) {
      setIsAsking("names");
      try {
        const heads = parts.map(headOf);
        const read = await api<{ sources: SourceName[] }>(
          "POST",
          "/note-import/sources/names",
          { heads },
          control.signal,
        );
        // Where the model found no name, the first line is still a better start than nothing.
        names = read.sources.map((one, index) =>
          one.title || one.show
            ? one
            : { ...one, title: names[index]!.title, person: one.person || names[index]!.person },
        );
      } catch (reason) {
        problem = messageOf(reason);
      }
    }
    setRunning(null);
    setIsAsking(null);
    if (control.signal.aborted) return;
    onSources(
      parts.map((words, index) => ({ ...names[index]!, id: crypto.randomUUID(), text: words, isOut: false })),
      problem,
    );
  };
  const submit = () => form.current?.querySelector<HTMLElement>("[type=submit]");
  const sort = async (isPlain: boolean) => {
    if (running) return;
    if (!text.trim()) return setError("Paste some notes first.");
    const control = new AbortController();
    request.current = control;
    setRunning(control);
    setIsAsking(isPlain ? null : "notes");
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
      setIsAsking(null);
    }
  };
  return (
    <div className="stack import-paste">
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
          if (!book && !isOne.current && isFromMany(text)) void findSources();
          else void sort(!hasModel);
        }}
      >
        <Field
          label="Your notes"
          hint="Copy a note from iCloud.com or a page from Google Docs and paste it here. Bullets and headings are kept."
          error={error}
        >
          {(control) => (
            <textarea
              {...control}
              rows={14}
              readOnly={running !== null}
              value={text}
              onPaste={(event) => {
                const { clipboardData: copy, currentTarget: box } = event;
                if (running) return;
                const marked = markedText(copy.getData("text/html"), copy.getData("text/plain"));
                if (marked === null) return;
                event.preventDefault();
                // The old command is the only one that leaves Undo working.
                if (document.execCommand("insertText", false, marked)) return;
                box.setRangeText(marked, box.selectionStart, box.selectionEnd, "end");
                onText(box.value);
              }}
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
          {!running && !book && hasParts && (
            <Button
              onClick={() => {
                void findSources();
                rescueFocus(submit);
              }}
            >
              Divide it by source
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
            (isAsking === "names"
              ? "The model is reading what your notes are from."
              : "The model is reading your notes. A long note can take a few minutes. Keep this page open.")}
        </p>
        {isAsking && (
          <Waiting
            reader={providerLabel(settings!.provider)}
            what={
              isAsking === "names"
                ? "what your notes are from"
                : lineCount(text.split("\n").filter((line) => line.trim()).length)
            }
          />
        )}
      </form>
    </div>
  );
}

const WAIT_MS = 1000;
const LONG_S = 60;

/** Shows that the model still works. It reports no progress, so this shows the time and claims no more. */
function Waiting({ reader, what }: { reader: string; what: string }) {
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
            {reader} is reading {what}…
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

function Done({ ids, again, onAgain }: { ids: string[]; again: string; onAgain: () => void }) {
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
        <Button onClick={onAgain}>{again}</Button>
        {!isUndone && <Button onClick={() => void undo()}>Undo this import</Button>}
      </div>
    </div>
  );
}
