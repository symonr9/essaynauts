"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { displayTitle } from "@/features/essays/shared/essays";
import { NoteCard } from "@/features/notes/client/note-card";
import { BookWorldLink } from "@/features/worlds/client/essay-worlds";
import type { NotePage } from "@/features/notes/shared/notes";
import { api, ApiError, messageOf } from "@/ui/api";
import { useCreate } from "@/ui/use-create";
import { Button, Dialog, Field, Message, Notice, Tabs } from "@/ui/controls";
import { Loaded } from "@/ui/loaded";
import { Paged } from "@/ui/paged";
import { rescueFocus } from "@/ui/rescue-focus";
import { type Draft, useDraft } from "@/ui/use-draft";
import { useResource } from "@/ui/use-resource";
import {
  type Book,
  describeEdition,
  type Edition,
  type Status,
  STATUSES,
  statusLabel,
} from "../shared/library";
import { BookCover, CoverField, takeCoverMissed } from "./cover";
import { EditionFields, editionText, type EditionValues, editionValues, NO_EDITION } from "./edition-fields";
import { Stars } from "./library-page";
import { TagEditor } from "./tags";

type View = "notes" | "reading" | "details";

export function BookPageView({ id }: { id: string }) {
  const resource = useResource<Book>(`/books/${id}`);
  return (
    <Loaded resource={resource} what="this book">
      {(book) => <Detail book={book} onChange={resource.set} onReload={resource.reload} />}
    </Loaded>
  );
}

interface DetailProps {
  book: Book;
  onChange: (book: Book) => void;
  onReload: () => Promise<void>;
}

function Detail({ book, onChange, onReload }: DetailProps) {
  const [view, setView] = useState<View>("notes");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [coverMissed] = useState(() => takeCoverMissed(book.id));
  const preferred = book.editions.find((edition) => edition.id === book.preferredEditionId);
  const setHidden = async (hidden: boolean) => {
    setError(null);
    try {
      onChange(await api<Book>("POST", `/books/${book.id}/${hidden ? "hide" : "unhide"}`));
      setNotice(
        hidden
          ? "This book is hidden. Its Notes, essays and discoveries stay. Importing it again will not bring it back."
          : "This book is back in your library.",
      );
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  return (
    <>
      <p className="small">
        <Link href="/library">Library</Link>
      </p>
      <header className="panel stack">
        <div className="row row-between">
          <BookCover id={book.id} cover={book.cover} size="small" />
          <BookWorldLink
            bookId={book.id}
            version={JSON.stringify([book.revision, book.discoveries, preferred?.pages])}
          />
          <div className="grow stack-tight">
            <h1>{book.title}</h1>
            <p className="quiet">
              {[book.author || "Author not recorded", preferred && describeEdition(preferred)]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <p className="row small">
              <span className="badge">{statusLabel(book.status)}</span>
              <Stars rating={book.rating} />
              {book.finishedOn && <span>Finished {book.finishedOn}</span>}
            </p>
          </div>
          <div className="row">
            <Link className="button" data-kind="primary" href={`/notes/new?kind=quote&book=${book.id}`}>
              Save a Quote
            </Link>
            <Link className="button" href={`/notes/new?kind=thought&book=${book.id}`}>
              Add a Note
            </Link>
            <Link className="button" href={`/essays/new?book=${book.id}`}>
              Start an essay
            </Link>
          </div>
        </div>
        {book.hidden && <Message>This book is hidden from your library.</Message>}
        {coverMissed && !book.cover && (
          <Message tone="warn">The cover could not be added. You can upload one in Book details.</Message>
        )}
      </header>
      <Notice>{notice}</Notice>
      {error && <Message tone="bad">{error}</Message>}
      <Tabs
        label="About this book"
        value={view}
        onChange={setView}
        options={[
          { value: "notes", label: "Quotes and Notes" },
          { value: "reading", label: "Your reading" },
          { value: "details", label: "Book details" },
        ]}
      >
        {view === "notes" && <BookNotes book={book} />}
        {view === "reading" && <Reading key={book.id} book={book} onSaved={onChange} onReload={onReload} />}
        {view === "details" && (
          <>
            <CoverField
              bookId={book.id}
              title={book.title}
              cover={book.cover}
              onChange={(cover) => onChange({ ...book, cover })}
            />
            <About key={book.id} book={book} onSaved={onChange} onReload={onReload} />
            <Editions book={book} onChange={onChange} onNotice={setNotice} onReload={onReload} />
            <TagEditor
              key={book.id}
              kind="books"
              id={book.id}
              tags={book.tags}
              onChange={(tags) => onChange({ ...book, tags })}
            />
            <div>
              <Button onClick={() => void setHidden(!book.hidden)}>
                {book.hidden ? "Return to my library" : "Hide from my library"}
              </Button>
            </div>
          </>
        )}
      </Tabs>
    </>
  );
}

function BookNotes({ book }: { book: Book }) {
  return (
    <>
      {book.reflection && (
        <section className="card" aria-label="Your reflection">
          <h2 className="small">Your reflection</h2>
          <p className="prose">{book.reflection}</p>
        </section>
      )}
      <Paged<NotePage> path={`/notes?book=${book.id}`} what="Notes">
        {({ notes }) =>
          notes.length ? (
            <ul className="grid">
              {notes.map((note) => (
                <li key={note.id}>
                  <NoteCard note={note} from={book.id} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty quiet">Quotes and Notes about this book will appear here.</p>
          )
        }
      </Paged>
      {book.essays.length > 0 && (
        <section className="stack-tight" aria-label="Essays about this book">
          <h2>Essays</h2>
          <ul className="stack-tight">
            {book.essays.map((essay) => (
              <li key={essay.id}>
                <Link href={`/essays/${essay.id}`}>{displayTitle(essay.title)}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

interface FormProps {
  book: Book;
  onSaved: (book: Book) => void;
  onReload: () => Promise<void>;
}

/** Save a group of fields. A newer version elsewhere is never overwritten. */
function useSave({ book, onSaved, onReload }: FormProps) {
  const [error, setError] = useState<{ text: string; stale: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const save = async (values: object, describe: (next: Book) => string = () => "") => {
    setBusy(true);
    setError(null);
    setDone("");
    try {
      const next = await api<Book>("PATCH", `/books/${book.id}`, { baseRevision: book.revision, ...values });
      onSaved(next);
      setDone(`Saved. ${describe(next)}`.trim());
      return true;
    } catch (reason) {
      const stale = reason instanceof ApiError && reason.code === "stale_revision";
      setError({ text: messageOf(reason), stale });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const reload = async () => {
    await onReload();
    setError(null);
  };
  return { error, busy, done, save, reload };
}

interface FormActionsProps<T> {
  draft: Draft<T>;
  form: Omit<ReturnType<typeof useSave>, "save">;
}

/** The end of every form: what went wrong, Save, and whether the words here are saved. */
function FormActions<T>({ draft, form }: FormActionsProps<T>) {
  const { error, busy, done, reload } = form;
  const save = useRef<HTMLDivElement>(null);
  const toSave = () => rescueFocus(() => save.current?.querySelector("button"));
  return (
    <>
      {draft.restored && <Message>These changes are from your earlier visit and are not saved yet.</Message>}
      {draft.outdated && (
        <Message tone="warn">
          Something you are changing here was also changed elsewhere. Saving replaces it with what you see.
        </Message>
      )}
      {error && (
        <Message tone="bad">
          <p>{error.text} What you typed is still here.</p>
          {error.stale && (
            <div>
              <Button onClick={() => void reload().then(toSave)}>Load the newer version</Button>
            </div>
          )}
        </Message>
      )}
      <div className="row" ref={save}>
        <Button type="submit" kind="primary" busy={busy}>
          Save
        </Button>
        {draft.dirty && (
          <Button
            onClick={() => {
              draft.clear();
              toSave();
            }}
          >
            Discard changes
          </Button>
        )}
        <span className="small quiet" role="status">
          {draft.dirty ? "Not saved yet" : done}
        </span>
      </div>
    </>
  );
}

const readingOf = (book: Book) => ({
  status: book.status,
  rating: book.rating?.toString() ?? "",
  startedOn: book.startedOn ?? "",
  finishedOn: book.finishedOn ?? "",
  reflection: book.reflection ?? "",
});

function Reading(props: FormProps) {
  const { book } = props;
  const draft = useDraft(`reading:${book.id}`, readingOf(book));
  const { save, ...form } = useSave(props);
  const { value, set } = draft;
  const submit = async () => {
    const values = {
      ...value,
      rating: value.rating ? Number(value.rating) : null,
      startedOn: value.startedOn || null,
      finishedOn: value.finishedOn || null,
    };
    const found = ({ discoveries }: Book) => Number(discoveries.started) + Number(discoveries.finished);
    const saved = await save(values, (next) => {
      const gained = found(next) - found(book);
      return gained
        ? `Your reading grew ${gained === 1 ? "a new Flora" : "two new Flora"} in this book’s world.`
        : "";
    });
    if (saved) draft.clear(value);
  };
  return (
    <form
      className="panel stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (!form.busy) void submit();
      }}
    >
      <div className="grid">
        <Field label="Reading status" hint="A first start or finish stays recorded if you change this later.">
          {(control) => (
            <select
              {...control}
              value={value.status}
              onChange={(event) => set({ status: event.target.value as Status })}
            >
              {STATUSES.map((status) => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Rating">
          {(control) => (
            <select
              {...control}
              value={value.rating}
              onChange={(event) => set({ rating: event.target.value })}
            >
              <option value="">No rating</option>
              {[1, 2, 3, 4, 5].map((rating) => (
                <option key={rating} value={rating}>
                  {rating} of 5
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Started on">
          {(control) => (
            <input
              {...control}
              type="date"
              value={value.startedOn}
              onChange={(event) => set({ startedOn: event.target.value })}
            />
          )}
        </Field>
        <Field
          label="Finished on"
          hint={book.readCount > 1 ? `You have read this ${book.readCount} times.` : undefined}
        >
          {(control) => (
            <input
              {...control}
              type="date"
              value={value.finishedOn}
              onChange={(event) => set({ finishedOn: event.target.value })}
            />
          )}
        </Field>
      </div>
      <Field label="Your reflection" hint="Private. It is never added to an essay by itself.">
        {(control) => (
          <textarea
            {...control}
            dir="auto"
            maxLength={50_000}
            value={value.reflection}
            onChange={(event) => set({ reflection: event.target.value })}
          />
        )}
      </Field>
      <FormActions draft={draft} form={form} />
    </form>
  );
}

const aboutOf = (book: Book) => ({
  title: book.title,
  author: book.author,
  genre: book.genre ?? "",
  description: book.description ?? "",
  series: book.series ?? "",
  seriesPlace: book.seriesPlace?.toString() ?? "",
  firstYear: book.firstYear?.toString() ?? "",
});

function About(props: FormProps) {
  const { book } = props;
  const draft = useDraft(`about:${book.id}`, aboutOf(book));
  const { save, ...form } = useSave(props);
  const { value, set } = draft;
  const submit = async () => {
    const seriesPlace = value.series.trim() && value.seriesPlace.trim() ? Number(value.seriesPlace) : null;
    const firstYear = value.firstYear.trim() ? Number(value.firstYear) : null;
    if (await save({ ...value, seriesPlace, firstYear })) draft.clear(value);
  };
  return (
    <form
      className="panel stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (!form.busy) void submit();
      }}
    >
      <div className="grid">
        <Field label="Title (required)">
          {(control) => (
            <input
              {...control}
              required
              maxLength={500}
              value={value.title}
              onChange={(event) => set({ title: event.target.value })}
            />
          )}
        </Field>
        <Field label="Author">
          {(control) => (
            <input
              {...control}
              maxLength={300}
              value={value.author}
              onChange={(event) => set({ author: event.target.value })}
            />
          )}
        </Field>
        <Field label="Genre">
          {(control) => (
            <input
              {...control}
              maxLength={200}
              value={value.genre}
              onChange={(event) => set({ genre: event.target.value })}
            />
          )}
        </Field>
        <Field label="Series">
          {(control) => (
            <input
              {...control}
              maxLength={200}
              value={value.series}
              onChange={(event) => set({ series: event.target.value })}
            />
          )}
        </Field>
        <Field label="Number in the series">
          {(control) => (
            <input
              {...control}
              inputMode="decimal"
              pattern="[0-9]{1,3}([.][0-9]{1,2})?"
              title="Use a number, such as 2 or 2.5."
              autoComplete="off"
              value={value.seriesPlace}
              onChange={(event) => set({ seriesPlace: event.target.value })}
            />
          )}
        </Field>
        <Field label="First published">
          {(control) => (
            <input
              {...control}
              inputMode="numeric"
              pattern="[0-9]{1,4}"
              title="Use a year, such as 1969."
              autoComplete="off"
              value={value.firstYear}
              onChange={(event) => set({ firstYear: event.target.value })}
            />
          )}
        </Field>
      </div>
      <Field
        label="What it is about"
        hint="Setting, ideas or images. The book’s world keeps the shape it has."
      >
        {(control) => (
          <textarea
            {...control}
            dir="auto"
            maxLength={5000}
            value={value.description}
            onChange={(event) => set({ description: event.target.value })}
          />
        )}
      </Field>
      <FormActions draft={draft} form={form} />
    </form>
  );
}

interface EditionsProps {
  onReload: () => Promise<void>;
  book: Book;
  onChange: (book: Book) => void;
  onNotice: (text: string | null) => void;
}

function Editions({ book, onChange, onNotice, onReload }: EditionsProps) {
  const [editing, setEditing] = useState<Edition | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const prefer = async (edition: Edition) => {
    setError(null);
    try {
      onChange(
        await api<Book>("PATCH", `/books/${book.id}`, {
          baseRevision: book.revision,
          preferredEditionId: edition.id,
        }),
      );
      onNotice("New Quotes will use this edition. Quotes you saved keep theirs.");
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  return (
    <section className="stack-tight" aria-labelledby="editions-title">
      <div className="row row-between">
        <h2 id="editions-title">Editions</h2>
        <Button icon="plus" onClick={() => setEditing("new")}>
          Add an edition
        </Button>
      </div>
      {error && <Message tone="bad">{error}</Message>}
      <ul className="stack-tight">
        {book.editions.map((edition) => {
          const label = describeEdition(edition);
          const isPreferred = edition.id === book.preferredEditionId;
          return (
            <li key={edition.id} className="card row row-between">
              <div className="grow">
                <p>{label}</p>
                <p className="small quiet">
                  {[isPreferred && "Preferred", edition.pages && `${edition.pages} pages`]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {edition.goodreadsId && (
                  <p className="small">
                    <a
                      href={`https://www.goodreads.com/book/show/${edition.goodreadsId}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open on Goodreads (opens a website)
                    </a>
                  </p>
                )}
              </div>
              <div className="row">
                {!isPreferred && (
                  <Button aria-label={`Prefer ${label}`} onClick={() => void prefer(edition)}>
                    Prefer
                  </Button>
                )}
                <Button aria-label={`Edit ${label}`} onClick={() => setEditing(edition)}>
                  Edit
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <Dialog
        title={editing === "new" ? "Add an edition" : "Edit edition"}
        open={editing !== null}
        onClose={() => setEditing(null)}
      >
        {editing && (
          <EditionForm
            bookId={book.id}
            edition={book.editions.find((item) => editing !== "new" && item.id === editing.id) ?? null}
            onReload={onReload}
            onClose={() => setEditing(null)}
            onSaved={(next) => {
              onChange(next);
              setEditing(null);
              onNotice("Saved.");
            }}
          />
        )}
      </Dialog>
    </section>
  );
}

interface EditionFormProps {
  bookId: string;
  edition: Edition | null;
  onSaved: (book: Book) => void;
  onReload: () => Promise<void>;
  onClose: () => void;
}

function EditionForm({ bookId, edition, onSaved, onReload, onClose }: EditionFormProps) {
  const saved = edition ? editionText(edition) : NO_EDITION;
  const draftKey = `edition:${edition?.id ?? `new:${bookId}`}`;
  const create = useCreate(draftKey);
  const draft = useDraft<EditionValues>(draftKey, saved);
  const [error, setError] = useState<{ text: string; stale: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const values = editionValues(draft.value);
      const next = edition
        ? await api<Book>("PUT", `/editions/${edition.id}`, { ...values, base: editionValues(saved) })
        : await create<Book>(`/books/${bookId}/editions`, values);
      draft.clear();
      onSaved(next);
    } catch (reason) {
      const stale = reason instanceof ApiError && reason.code === "stale_revision";
      setError({ text: messageOf(reason), stale });
      setBusy(false);
    }
  };
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void save();
      }}
    >
      {draft.restored && <Message>This is what you typed earlier. It is not saved yet.</Message>}
      {draft.outdated && (
        <Message tone="warn">
          Something you are changing here was also changed elsewhere. Saving replaces it with what you see.
        </Message>
      )}
      <EditionFields value={draft.value} onChange={(next) => !busy && draft.set(next)} />
      {error && (
        <Message tone="bad">
          <p>{error.text} What you typed is still here.</p>
          {error.stale && (
            <div>
              <Button onClick={() => void onReload().then(() => setError(null))}>
                Load the newer version
              </Button>
            </div>
          )}
        </Message>
      )}
      <div className="row">
        <Button type="submit" kind="primary" busy={busy}>
          Save edition
        </Button>
        <Button
          onClick={() => {
            draft.clear();
            onClose();
          }}
        >
          {draft.dirty ? "Discard changes" : "Cancel"}
        </Button>
      </div>
    </form>
  );
}
