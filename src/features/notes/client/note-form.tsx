"use client";

import { useEffect, useId, useRef, useState } from "react";
import { bookLabel, BookPicker, type PickedBook } from "@/features/library/client/book-picker";
import { EpisodeField, EpisodePicker, hasEpisodes } from "@/features/library/client/episode-field";
import { ReadingDate } from "@/features/library/client/reading-date";
import { type Book, type BookPage, describeEdition } from "@/features/library/shared/library";
import { TagChips, withTags } from "@/features/library/client/tags";
import { wordsFor } from "@/features/library/shared/media";
import { api, ApiError, messageOf } from "@/ui/api";
import { useCreate } from "@/ui/use-create";
import { Button, CardChoice, DiscardButton, Field, Message } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { Icon } from "@/ui/icon";
import { useWindow } from "@/ui/in-window";
import { InWindowPart } from "@/ui/page-top";
import { isMac } from "@/ui/keys";
import { rescueFocus } from "@/ui/rescue-focus";
import { type Draft, useDraft } from "@/ui/use-draft";
import { useResource } from "@/ui/use-resource";
import { KINDS, type Note, type NoteKind } from "../shared/notes";
import { iconOfKind } from "./note-card";

export interface NoteValues {
  kind: NoteKind;
  text: string;
  commentary: string;
  source: PickedBook | null;
  editionId: string;
  chapter: string;
  page: string;
  attribution: string;
  url: string;
  happenedOn: string;
  books: PickedBook[];
  /** Which episode or part of a linked work, by the ID of the work. */
  parts: Record<string, string>;
  tags: string[];
  /** A tag typed and not yet added. It is saved with the rest. */
  tag: string;
}

export const EMPTY_NOTE: NoteValues = {
  kind: "thought",
  text: "",
  commentary: "",
  source: null,
  editionId: "",
  chapter: "",
  page: "",
  attribution: "",
  url: "",
  happenedOn: "",
  books: [],
  parts: {},
  tags: [],
  tag: "",
};

/** What the picker gives for a work, so choosing the same one again changes nothing. */
const pickedFrom = ({ id, title, author, medium }: PickedBook): PickedBook => ({ id, title, author, medium });

export const noteValues = (note: Note): NoteValues => ({
  kind: note.kind,
  text: note.text,
  commentary: note.commentary,
  source: note.source && pickedFrom(note.source),
  editionId: note.edition?.id ?? "",
  chapter: note.chapter,
  page: note.page,
  attribution: note.attribution,
  url: note.url ?? "",
  happenedOn: note.happenedOn ?? "",
  books: note.books.map(pickedFrom),
  parts: Object.fromEntries(note.books.filter(({ part }) => part).map(({ id, part }) => [id, part])),
  tags: [],
  tag: "",
});

/** Send only what the chosen kind uses, so hidden fields cannot add anything. */
function requestOf(value: NoteValues) {
  const { kind } = value;
  return {
    text: value.text,
    commentary: kind === "quote" || kind === "link" ? value.commentary : "",
    bookId: kind === "quote" ? (value.source?.id ?? null) : null,
    editionId: kind === "quote" && value.source ? value.editionId || null : null,
    chapter: kind === "quote" ? value.chapter : "",
    page: kind === "quote" ? value.page : "",
    attribution: kind === "quote" || kind === "link" ? value.attribution : "",
    url: kind === "link" ? value.url.trim() || null : null,
    happenedOn: kind === "anecdote" ? value.happenedOn || null : null,
    books: value.books.map((book) => book.id),
    parts: Object.fromEntries(
      value.books.filter(({ medium }) => hasEpisodes(medium)).map(({ id }) => [id, value.parts[id] ?? ""]),
    ),
  };
}

const TEXT_LABEL: Record<NoteKind, string> = {
  thought: "Your thought (required)",
  quote: "Exact words (required)",
  anecdote: "What happened (required)",
  link: "Words from the page",
};

/** Choosing the same book again, or returning to the saved one, keeps its edition. */
const editionFor = (bookId: string | undefined, ...known: NoteValues[]) =>
  known.find((item) => item.editionId && item.source?.id === bookId)?.editionId ?? "";

/** An episode, and a time in it, belong to their show alone. */
const leavingEpisode = (from: PickedBook | null, to?: PickedBook) =>
  from && hasEpisodes(from.medium) && from.id !== to?.id ? { chapter: "", page: "" } : {};

interface NoteFormProps {
  /** Keeps unsaved text apart for each Note. */
  draftKey: string;
  initial: NoteValues;
  note?: Note;
  onSaved: (note: Note) => void;
  /** A save begins, so what was said about the last one is over. */
  onSaving?: () => void;
  /** Stay here for another Note, with where this one came from filled in. */
  onAnother?: (note: Note, kept: Partial<NoteValues>) => void;
  onCancel?: () => void;
  onReload?: () => Promise<void>;
}

export function NoteForm({
  draftKey,
  initial,
  note,
  onSaved,
  onSaving,
  onAnother,
  onCancel,
  onReload,
}: NoteFormProps) {
  const create = useCreate(draftKey);
  const around = useWindow();
  const draft = useDraft<NoteValues>(draftKey, initial);
  const { value } = draft;
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const formId = useId();
  useEntered({ dirty: draft.dirty, discard: draft.clear, busy });
  // A window for a new Note is opened to write in.
  const isToWrite = around !== null && !note;
  useEffect(() => {
    if (isToWrite) rescueFocus(() => form.current?.querySelector<HTMLElement>("textarea"));
  }, [isToWrite]);
  const dateHint = useId();
  const [picking, setPicking] = useState<"source" | "books" | null>(null);
  /** The podcast whose episodes are listed. A linked one keeps its episode apart from the source of a Quote. */
  const [listed, setListed] = useState<(PickedBook & { isSource: boolean }) | null>(null);
  // Nothing typed during a save can be lost, because the form takes no changes until it ends.
  const set: typeof draft.set = (change) => !busy && draft.set(change);
  const own = value.kind === "thought" || value.kind === "anecdote";
  const leavesOut =
    (own && value.commentary.trim() && "Your thoughts about it") ||
    (value.kind !== "quote" && (value.source || value.chapter || value.page) && "Where the quote is from");
  const save = async (isAnother: boolean) => {
    setBusy(true);
    setError(null);
    onSaving?.();
    try {
      const body = requestOf(value);
      const saved = note
        ? await api<Note>("PATCH", `/notes/${note.id}`, { ...body, baseRevision: note.revision })
        : await create<Note>("/notes", {
            ...body,
            kind: value.kind,
            tags: withTags(value.tags, value.tag),
          });
      draft.clear();
      if (!isAnother || !onAnother) return onSaved(saved);
      const { kind, source, editionId, chapter, attribution, books, parts } = value;
      onAnother(saved, { kind, source, editionId, chapter, attribution, books, parts });
      setStale(false);
      setBusy(false);
      form.current?.querySelector<HTMLElement>(kind === "link" ? "input[type=url]" : "textarea")?.focus();
    } catch (reason) {
      setStale(reason instanceof ApiError && reason.code === "stale_revision");
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  return (
    <>
      <form
        ref={form}
        id={formId}
        className={around ? "stack" : "panel stack"}
        aria-label={note ? "Edit note" : "New note"}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.nativeEvent.isComposing)
            return;
          // A question on top of the form has its own answers.
          const inner = (event.target as HTMLElement).closest("dialog");
          if (inner !== event.currentTarget.closest("dialog")) return;
          event.preventDefault();
          if (!event.repeat) event.currentTarget.requestSubmit();
        }}
        onSubmit={(event) => {
          event.preventDefault();
          const { submitter } = event.nativeEvent as SubmitEvent;
          if (!busy) void save(submitter?.getAttribute("value") === "another");
        }}
      >
        {draft.restored && <Message>We kept what you typed earlier. It isn’t saved yet.</Message>}
        {draft.outdated && (
          <Message tone="warn">
            This was also changed in another tab. Saving will replace that version.
          </Message>
        )}
        {!note && (
          <CardChoice
            legend="Type of note"
            name="kind"
            value={value.kind}
            options={KINDS.map((kind) => ({ ...kind, icon: iconOfKind(kind.value) }))}
            onChange={(kind) => set({ kind })}
          />
        )}
        {leavesOut && (
          <Message tone="warn">
            {leavesOut} won’t be saved with this kind of note. Choose{" "}
            {own && value.commentary.trim() ? "Quote or Link" : "Quote"} to keep it.
          </Message>
        )}
        {value.kind === "link" && (
          <Field label="Address (required)" hint="Only the address is saved, not the page.">
            {(control) => (
              <input
                {...control}
                type="url"
                data-long=""
                required
                maxLength={2000}
                autoComplete="off"
                spellCheck={false}
                value={value.url}
                onChange={(event) => set({ url: event.target.value })}
              />
            )}
          </Field>
        )}
        <Field
          label={TEXT_LABEL[value.kind]}
          hint={value.kind === "quote" ? "Copy it word for word. Your own thoughts go below." : undefined}
        >
          {(control) => (
            <textarea
              {...control}
              className={value.kind === "quote" ? "serif note-text" : "note-text"}
              dir="auto"
              required={value.kind !== "link"}
              maxLength={500_000}
              value={value.text}
              onChange={(event) => set({ text: event.target.value })}
            />
          )}
        </Field>
        {value.kind === "quote" && (
          <Source
            draft={{ ...draft, set }}
            isNew={!note}
            onPick={() => setPicking("source")}
            onChoose={(source) => setListed({ ...source, isSource: true })}
          />
        )}
        {value.kind === "anecdote" && (
          <div className="stack-tight">
            <ReadingDate
              legend="When it happened"
              aria-describedby={dateHint}
              value={value.happenedOn}
              onChange={(happenedOn) => set({ happenedOn })}
            />
            <p id={dateHint} className="small quiet">
              Optional. You can enter just the year.
            </p>
          </div>
        )}
        {value.kind === "link" && (
          <Field label="Author or site">
            {(control) => (
              <input
                {...control}
                maxLength={200}
                value={value.attribution}
                onChange={(event) => set({ attribution: event.target.value })}
              />
            )}
          </Field>
        )}
        {(value.kind === "quote" || value.kind === "link") && (
          <Field
            label="Your thoughts about it"
            hint={
              value.kind === "quote" ? "These won’t show up when you use the quote in an essay." : undefined
            }
          >
            {(control) => (
              <textarea
                {...control}
                dir="auto"
                maxLength={500_000}
                value={value.commentary}
                onChange={(event) => set({ commentary: event.target.value })}
              />
            )}
          </Field>
        )}
        <section className="stack-tight" aria-label="Linked works">
          <h2 className="small">Also about</h2>
          {value.books.length > 0 && (
            <ul className="stack-tight">
              {value.books.map((book) => (
                <li key={book.id} className="stack-tight">
                  <span>{bookLabel(book)}</span>
                  {hasEpisodes(book.medium) && (
                    <EpisodeField
                      work={book}
                      isLinked
                      value={value.parts[book.id] ?? ""}
                      onChange={(part) => set((now) => ({ parts: { ...now.parts, [book.id]: part } }))}
                      onChoose={() => setListed({ ...book, isSource: false })}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="row">
            <Button icon="library" onClick={() => setPicking("books")}>
              {value.books.length ? "Change links" : "Link from your library"}
            </Button>
            {!note && value.kind !== "quote" && !value.books.length && (
              <NowReading onPick={(book) => set({ books: [book] })} />
            )}
          </div>
        </section>
        {!note && (
          <TagChips
            tags={value.tags}
            text={value.tag}
            onText={(tag) => set({ tag })}
            onChange={(tags, tag = value.tag) => set({ tags, tag })}
          />
        )}
        <InWindowPart slot="say">
          {error && (
            <Message tone="bad">
              <p>{error} Your changes are still here.</p>
              {stale && onReload && (
                <div>
                  <Button onClick={() => void onReload().then(() => setError(null))}>
                    Load the latest, keep my changes
                  </Button>
                </div>
              )}
            </Message>
          )}
        </InWindowPart>
        <InWindowPart slot="foot">
          <div className="row">
            <Button
              type="submit"
              form={formId}
              kind="primary"
              busy={busy}
              data-tip={isMac() ? "⌘ Enter" : "Ctrl+Enter"}
              aria-keyshortcuts="Control+Enter Meta+Enter"
            >
              Save
            </Button>
            {onAnother && (
              <Button
                type="submit"
                form={formId}
                value="another"
                icon="plus"
                iconOnly="Save and add another"
                busy={busy}
              />
            )}
            <DiscardButton
              dirty={draft.dirty}
              label={onCancel ? "Cancel" : "Clear"}
              idle={onCancel && "Cancel"}
              icon={!onCancel ? "trash" : onAnother ? "close" : undefined}
              busy={busy}
              onDiscard={() => {
                draft.clear();
                onCancel?.();
                rescueFocus(() => form.current?.querySelector<HTMLElement>("textarea"));
              }}
            >
              {note
                ? "Your saved note won’t change. You can’t undo this."
                : "This note hasn’t been saved, and you can’t undo this."}
            </DiscardButton>
            <span className="small quiet" role="status">
              {draft.dirty ? "Unsaved changes" : ""}
            </span>
          </div>
        </InWindowPart>
      </form>
      <EpisodePicker
        work={listed}
        chosen={listed?.isSource ? value.chapter : ((listed && value.parts[listed.id]) ?? "")}
        onClose={() => setListed(null)}
        onPick={(title) =>
          set((now) =>
            listed!.isSource ? { chapter: title } : { parts: { ...now.parts, [listed!.id]: title } },
          )
        }
      />
      <BookPicker
        title={picking === "source" ? "Where is this quote from?" : "What is this about?"}
        open={picking !== null}
        single={picking === "source"}
        picked={picking === "source" ? (value.source ? [value.source] : []) : value.books}
        onClose={() => setPicking(null)}
        onPick={(books) =>
          set(
            picking === "source"
              ? {
                  source: books[0] ?? null,
                  editionId: editionFor(books[0]?.id, value, initial),
                  ...leavingEpisode(value.source, books[0]),
                }
              : { books },
          )
        }
      />
    </>
  );
}

/** The few works in progress, because a new Note is most often about one of them. */
const FEW = 4;

function NowReading({ onPick }: { onPick: (book: PickedBook) => void }) {
  const { data } = useResource<BookPage>("/books?status=reading&sort=recent&dir=desc");
  const books = data?.books.slice(0, FEW) ?? [];
  if (!books.length) return null;
  return (
    <div className="row" role="group" aria-label="In progress now">
      {books.map(({ id, title, author, medium }) => (
        <Button
          key={id}
          className="button-pick"
          onClick={(event) => {
            const row = event.currentTarget.closest("fieldset, section");
            onPick({ id, title, author, medium });
            // This button goes with the choice, and the one that changes it comes in its place.
            rescueFocus(() => row?.querySelector("button"));
          }}
        >
          <Icon name={medium} />
          <span>{title}</span>
        </Button>
      ))}
    </div>
  );
}

interface SourceProps {
  draft: Draft<NoteValues>;
  isNew: boolean;
  onPick: () => void;
  onChoose: (source: PickedBook) => void;
}

function Source({ draft, isNew, onPick, onChoose }: SourceProps) {
  const { value, set } = draft;
  const book = useResource<Book>(value.source ? `/books/${value.source.id}` : null);
  const words = wordsFor(value.source?.medium ?? "book");
  const editions = value.source && book.data?.id === value.source.id ? book.data.editions : [];
  const text = (name: "chapter" | "page" | "attribution", label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      {(control) => (
        <input
          {...control}
          maxLength={200}
          autoComplete="off"
          value={value[name]}
          onChange={(event) => set({ [name]: event.target.value })}
        />
      )}
    </Field>
  );
  return (
    <fieldset className="stack">
      <legend className="small">
        <strong>Where it’s from</strong>
      </legend>
      <div className="row">
        {value.source ? (
          <>
            <span>{bookLabel(value.source)}</span>
            <Button onClick={onPick}>Change source</Button>
            <Button
              onClick={(event) => {
                const row = event.currentTarget.parentElement;
                set({ source: null, editionId: "", ...leavingEpisode(value.source) });
                rescueFocus(() => row?.querySelector("button"));
              }}
            >
              Not from my library
            </Button>
          </>
        ) : (
          <>
            <Button icon="library" onClick={onPick}>
              Choose from your library
            </Button>
            {isNew && <NowReading onPick={(source) => set({ source, editionId: "" })} />}
          </>
        )}
      </div>
      <div className="grid">
        {!value.source && text("attribution", "Who said it", "For quotes that aren’t from your library.")}
        {editions.length > 1 && (
          <Field label={words.version.replace(/^./, (first) => first.toUpperCase())}>
            {(control) => (
              <select
                {...control}
                value={value.editionId || book.data!.preferredEditionId || ""}
                onChange={(event) => set({ editionId: event.target.value })}
              >
                {editions.map((edition) => (
                  <option key={edition.id} value={edition.id}>
                    {describeEdition(edition, book.data!.medium) || "Original version"}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        {value.source && hasEpisodes(value.source.medium) ? (
          <EpisodeField
            work={value.source}
            value={value.chapter}
            onChange={(chapter) => set({ chapter })}
            onChoose={() => onChoose(value.source!)}
          />
        ) : (
          text("chapter", words.chapter.label, words.chapter.hint)
        )}
        {text("page", words.page.label, words.page.hint)}
      </div>
    </fieldset>
  );
}
