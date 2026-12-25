"use client";

import Link from "next/link";
import { useTab } from "@/ui/use-tab";
import { useRef, useState } from "react";
import { creditFor, isKeyFor, SHARE_ALIKE } from "@/features/lookup/shared/lookup";
import { displayTitle } from "@/features/essays/shared/essays";
import { NoteList } from "@/features/notes/client/note-list";
import { BookWorldView } from "@/features/worlds/client/book-world";
import { BookWorldArt } from "@/features/worlds/client/essay-worlds";
import { DiscoveryModals } from "@/features/worlds/client/discovery-modal";
import { isWebAddress, type NotePage } from "@/features/notes/shared/notes";
import { BackLink } from "@/ui/back-link";
import { PageTop } from "@/ui/page-top";
import { api, ApiError, messageOf } from "@/ui/api";
import { useCreate } from "@/ui/use-create";
import {
  Button,
  CancelButton,
  Dialog,
  DiscardButton,
  Field,
  Message,
  Notice,
  Tabs,
  useEntered,
} from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { ActionMenu } from "@/ui/menu";
import { Loaded } from "@/ui/loaded";
import { Paged } from "@/ui/paged";
import { Stars } from "@/ui/rating";
import { rescueFocus } from "@/ui/rescue-focus";
import { type Draft, useDraft } from "@/ui/use-draft";
import { useResource } from "@/ui/use-resource";
import { type Book, describeEdition, type Edition, statusLabel } from "../shared/library";
import { MAX_ADDRESS } from "../shared/address";
import {
  factsFrom,
  factsText,
  hasPage,
  kindName,
  type Medium,
  MEDIUM_OPTIONS,
  wordsFor,
} from "../shared/media";
import { BookCover, CoverField, takeCoverMissed } from "./cover";
import { EditionFields, editionText, type EditionValues, editionValues, NO_EDITION } from "./edition-fields";
import { FactFields } from "./fact-fields";
import { shownDate } from "../shared/dates";
import { MergeEntry } from "./merge-entry";
import { ReadingFields, readingText, readingValues } from "./reading-fields";
import { TagEditor } from "./tags";

type View = "notes" | "world" | "reading" | "details";
const VIEWS: Record<Medium, { value: View; label: string }[]> = Object.fromEntries(
  MEDIUM_OPTIONS.map(({ value, label }) => [
    value,
    [
      { value: "notes", label: "Quotes and Notes" },
      { value: "world", label: "World" },
      { value: "reading", label: wordsFor(value).own },
      { value: "details", label: `${label} details` },
    ],
  ]),
) as Record<Medium, { value: View; label: string }[]>;

export function BookPageView({ id }: { id: string }) {
  const resource = useResource<Book>(`/books/${id}`);
  return (
    <Loaded resource={resource} what="this page">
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
  const words = wordsFor(book.medium);
  const [view, setView] = useTab<View>(`book:${book.id}`, VIEWS[book.medium]);
  /** Goes up when the reader adds something to this world. */
  const [grown, setGrown] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isMerging, setMerging] = useState(false);
  /** Goes up after a merge, so the open tab reads again what came with it. */
  const [merges, setMerges] = useState(0);
  const [coverMissed] = useState(() => takeCoverMissed(book.id));
  const preferred = book.editions.find((edition) => edition.id === book.preferredEditionId);
  const setHidden = async (hidden: boolean) => {
    setError(null);
    try {
      onChange(await api<Book>("POST", `/books/${book.id}/${hidden ? "hide" : "unhide"}`));
      setNotice(
        hidden
          ? `This ${words.noun} is hidden. Its Notes, essays and discoveries stay. Importing it again will not bring it back.`
          : `This ${words.noun} is back in your library.`,
      );
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  return (
    <DiscoveryModals>
      <PageTop back={<BackLink home="/library" />} />
      <header className="panel stack">
        <div className="row row-between">
          <BookCover id={book.id} cover={book.cover} size="small" medium={book.medium} whole />
          <BookWorldArt
            bookId={book.id}
            version={JSON.stringify([book.revision, book.discoveries, preferred?.pages, grown, merges])}
            expected={book.discoveries.planetRevealed}
          />
          <div className="grow stack-tight">
            <h1>{book.title}</h1>
            <p className="quiet">
              {[
                book.medium !== "book" && kindName(book.medium, book.form),
                book.author || `${words.creator} not recorded`,
                book.medium !== "book" && book.firstYear,
                preferred && describeEdition(preferred, book.medium),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <p className="row small">
              <span className="badge">{statusLabel(book.status, book.medium)}</span>
              <Stars rating={book.rating} />
              {book.finishedOn && <span>{`${words.status.finished} ${shownDate(book.finishedOn)}`}</span>}
            </p>
          </div>
          <div className="book-actions-row">
            <nav className="book-actions" aria-label={`Things to do with ${book.title}`}>
              <Link className="button" data-kind="primary" href={`/notes/new?kind=quote&book=${book.id}`}>
                <Icon name="quote" />
                Save a Quote
              </Link>
              <Link className="button" href={`/notes/new?kind=thought&book=${book.id}`}>
                <Icon name="plus" />
                Add a Note
              </Link>
              <Link className="button" href={`/essays/new?book=${book.id}`}>
                <Icon name="essay" />
                Start an essay
              </Link>
              {book.url && isWebAddress(book.url) && (
                <a className="button" href={book.url} target="_blank" rel="noopener noreferrer">
                  <Icon name="external" />
                  Open {words.noun}
                  <span className="visually-hidden"> (opens in a new window)</span>
                </a>
              )}
            </nav>
            <ActionMenu
              className="card-menu"
              label={`Actions for ${book.title}`}
              items={[
                {
                  label: "Merge with another entry",
                  icon: "archive",
                  onSelect: () => setMerging(true),
                },
                {
                  label: book.hidden ? "Return to my library" : "Hide from my library",
                  icon: book.hidden ? "preview" : "never",
                  onSelect: () => void setHidden(!book.hidden),
                },
              ]}
            />
          </div>
        </div>
        {book.hidden && <Message>This {words.noun} is hidden from your library.</Message>}
        {coverMissed && !book.cover && (
          <Message tone="warn">
            The cover could not be added. You can add one in {words.label} details.
          </Message>
        )}
      </header>
      <Notice>{notice}</Notice>
      <MergeEntry
        book={book}
        open={isMerging}
        onClose={() => setMerging(false)}
        onReload={onReload}
        onMerged={(next, text) => {
          onChange(next);
          setNotice(text);
          setMerges((times) => times + 1);
        }}
      />
      {error && <Message tone="bad">{error}</Message>}
      <Tabs label={`About this ${words.noun}`} value={view} onChange={setView} options={VIEWS[book.medium]}>
        {view === "notes" && <BookNotes key={merges} book={book} />}
        {view === "world" && (
          <>
            {book.medium === "article" && !book.discoveries.planetRevealed && (
              <Message>Its world takes shape when you start or finish the article.</Message>
            )}
            <BookWorldView key={merges} bookId={book.id} onChange={() => setGrown((times) => times + 1)} />
          </>
        )}
        {view === "reading" && (
          <Reading key={`${book.id}:${merges}`} book={book} onSaved={onChange} onReload={onReload} />
        )}
        {view === "details" && (
          <>
            <CoverField
              bookId={book.id}
              subject={{
                title: book.title,
                creator: book.author,
                year: book.firstYear?.toString() ?? "",
                medium: book.medium,
              }}
              work={book.lookupKey && isKeyFor(book.lookupKey, "book") ? book.lookupKey : null}
              cover={book.cover}
              onChange={(cover) => onChange({ ...book, cover })}
            />
            <About key={`${book.id}:${merges}`} book={book} onSaved={onChange} onReload={onReload} />
            {book.lookupKey && <Credits book={book} work={book.lookupKey} />}
            <Editions book={book} onChange={onChange} onNotice={setNotice} onReload={onReload} />
            <TagEditor
              key={`${book.id}:${merges}`}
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
    </DiscoveryModals>
  );
}

/** Name the source of the details, and of words that may only be shared with a credit. */
function Credits({ book, work }: { book: Book; work: string }) {
  const credit = creditFor(work);
  if (!credit) return null;
  return (
    <p className="small quiet">
      Details from <a href={credit.link}>{credit.name}</a>.
      {credit.words && book.description && (
        <>
          {" "}
          The description began with words from <a href={credit.words.link}>{credit.words.name}</a>, shared
          under <a href={SHARE_ALIKE.link}>{SHARE_ALIKE.name}</a>.
        </>
      )}
    </p>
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
      <div className="row">
        <Link className="button" href={`/notes/new?kind=quote&book=${book.id}`}>
          <Icon name="plus" />
          Save a Quote
        </Link>
        <Link className="button" href={`/notes/new?kind=thought&book=${book.id}`}>
          <Icon name="plus" />
          Add a Note
        </Link>
      </div>
      <Paged<NotePage> path={`/notes?book=${book.id}`} what="Notes">
        {({ notes }, { reload }) => (
          <NoteList
            notes={notes}
            from={book.id}
            reload={reload}
            empty={`Quotes and Notes about this ${wordsFor(book.medium).noun} will appear here.`}
          />
        )}
      </Paged>
      <section className="stack-tight" aria-label={`Essays about this ${wordsFor(book.medium).noun}`}>
        <div className="row row-between">
          <h2>Essays</h2>
          <Link className="button" href={`/essays/new?book=${book.id}`}>
            <Icon name="plus" />
            Start an essay
          </Link>
        </div>
        {book.essays.length > 0 ? (
          <ul className="stack-tight">
            {book.essays.map((essay) => (
              <li key={essay.id}>
                <Link href={`/essays/${essay.id}`}>{displayTitle(essay.title)}</Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="quiet">Essays about this {wordsFor(book.medium).noun} will appear here.</p>
        )}
      </section>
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
        <DiscardButton
          dirty={draft.dirty}
          label="Discard changes"
          busy={busy}
          onDiscard={() => {
            draft.clear();
            toSave();
          }}
        >
          What you saved before stays as it is.
        </DiscardButton>
        <span className="small quiet" role="status">
          {draft.dirty ? "Not saved yet" : done}
        </span>
      </div>
    </>
  );
}

function Reading(props: FormProps) {
  const { book } = props;
  const draft = useDraft(`reading:${book.id}`, readingText(book));
  const { save, ...form } = useSave(props);
  const { value, set } = draft;
  const submit = async () => {
    // The count is sent only when the reader changed it, so a first finish still adds one.
    const readCount = Number(value.readCount);
    const values = { ...readingValues(value), ...(readCount !== book.readCount && { readCount }) };
    const found = ({ discoveries }: Book) => Number(discoveries.started) + Number(discoveries.finished);
    const saved = await save(values, (next) => {
      const gained = found(next) - found(book);
      const isNewWorld = next.discoveries.planetRevealed && !book.discoveries.planetRevealed;
      if (isNewWorld) return `This ${wordsFor(next.medium).noun} has a world now.`;
      return gained ? `${gained === 1 ? "A new Flora" : "Two new Flora"} grew in this world.` : "";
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
      <ReadingFields
        medium={book.medium}
        value={value}
        onChange={set}
        statusHint="A first start or finish stays recorded if you change this later."
      />
      <FormActions draft={draft} form={form} />
    </form>
  );
}

const aboutOf = (book: Book) => ({
  medium: book.medium,
  facts: factsText(book.medium, book.facts),
  title: book.title,
  author: book.author,
  genre: book.genre ?? "",
  description: book.description ?? "",
  series: book.series ?? "",
  seriesPlace: book.seriesPlace?.toString() ?? "",
  firstYear: book.firstYear?.toString() ?? "",
  url: book.url ?? "",
});

const isSameFacts = (one: Record<string, string>, other: Record<string, string>) =>
  Object.keys(other).every((name) => one[name] === other[name]);

function About(props: FormProps) {
  const { book } = props;
  const draft = useDraft(`about:${book.id}`, aboutOf(book));
  const { save, ...form } = useSave(props);
  const { value, set } = draft;
  const submit = async () => {
    const seriesPlace = value.series.trim() && value.seriesPlace.trim() ? Number(value.seriesPlace) : null;
    const firstYear = value.firstYear.trim() ? Number(value.firstYear) : null;
    const { medium, facts, url, ...rest } = value;
    const sent = {
      ...rest,
      seriesPlace,
      firstYear,
      // Sent only when changed, so details this version cannot read stay as they are.
      ...((medium !== book.medium || !isSameFacts(facts, factsText(medium, book.facts))) && {
        facts: factsFrom(medium, facts),
      }),
      ...(medium !== book.medium && { medium }),
      // The server lets go of it when a work turns out to have no page.
      ...(hasPage(medium) && { url }),
    };
    if (await save(sent)) draft.clear(value);
  };
  const words = wordsFor(value.medium);
  return (
    <form
      className="panel stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (!form.busy) void submit();
      }}
    >
      {!book.mediumFixed && (
        <Field label="What it is" hint="Details that only the earlier choice has are cleared when you save.">
          {(control) => (
            <select
              {...control}
              value={value.medium}
              onChange={(event) => set({ medium: event.target.value as Medium })}
            >
              {MEDIUM_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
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
        <Field label={words.creator}>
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
        <Field label={words.firstYear}>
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
        {hasPage(value.medium) && (
          <Field label="Web address">
            {(control) => (
              <input
                {...control}
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                maxLength={MAX_ADDRESS}
                value={value.url}
                onChange={(event) => set({ url: event.target.value })}
              />
            )}
          </Field>
        )}
        <FactFields
          medium={value.medium}
          value={value.facts}
          onChange={(change) => set((now) => ({ facts: { ...now.facts, ...change } }))}
        />
      </div>
      <Field
        label="What it is about"
        hint={
          book.discoveries.planetRevealed
            ? "Setting, ideas or images. Its world keeps the shape it has."
            : "Setting, ideas or images."
        }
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
  const words = wordsFor(book.medium);
  const article = book.medium === "book" ? "an" : "a";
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
      onNotice(`New Quotes will use this ${words.version}. Quotes you saved keep theirs.`);
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  return (
    <section className="stack-tight" aria-labelledby="editions-title">
      <div className="row row-between">
        <h2 id="editions-title">{words.versions}</h2>
        <Button icon="plus" onClick={() => setEditing("new")}>
          Add {article} {words.version}
        </Button>
      </div>
      {error && <Message tone="bad">{error}</Message>}
      <ul className="stack-tight">
        {book.editions.map((edition) => {
          const label = describeEdition(edition, book.medium) || "Original version";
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
        title={editing === "new" ? `Add ${article} ${words.version}` : `Edit ${words.version}`}
        open={editing !== null}
        onClose={() => setEditing(null)}
      >
        {editing && (
          <EditionForm
            bookId={book.id}
            medium={book.medium}
            edition={book.editions.find((item) => editing !== "new" && item.id === editing.id) ?? null}
            onReload={onReload}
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
  medium: Medium;
  edition: Edition | null;
  onSaved: (book: Book) => void;
  onReload: () => Promise<void>;
}

function EditionForm({ bookId, medium, edition, onSaved, onReload }: EditionFormProps) {
  const saved = edition ? editionText(edition) : NO_EDITION;
  const draftKey = `edition:${edition?.id ?? `new:${bookId}`}`;
  const create = useCreate(draftKey);
  const draft = useDraft<EditionValues>(draftKey, saved);
  const [error, setError] = useState<{ text: string; stale: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  useEntered({ dirty: draft.dirty, discard: draft.clear, busy });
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
      <EditionFields medium={medium} value={draft.value} onChange={(next) => !busy && draft.set(next)} />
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
          Save {wordsFor(medium).version}
        </Button>
        <CancelButton busy={busy} />
      </div>
    </form>
  );
}
