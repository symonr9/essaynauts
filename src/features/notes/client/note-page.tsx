"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import { LinkedWriting } from "@/features/connections/client/linked-writing";
import { newKey, Reflections, type Start } from "@/features/connections/client/reflections";
import { type Challenge, challenge } from "@/features/connections/shared/challenges";
import { asClaim, MAX_CLAIM } from "@/features/connections/shared/connections";
import { displayTitle } from "@/features/essays/shared/essays";
import { AddBook } from "@/features/library/client/add-book";
import { bookLabel } from "@/features/library/client/book-picker";
import { TagEditor } from "@/features/library/client/tags";
import { shownDate, shownDay } from "@/features/library/shared/dates";
import type { Book } from "@/features/library/shared/library";
import { BackLink } from "@/ui/back-link";
import { PageTop } from "@/ui/page-top";
import { api, ApiError, messageOf } from "@/ui/api";
import { useCreate } from "@/ui/use-create";
import { Button, CancelButton, Dialog, Field, Message, Notice, useEntered } from "@/ui/controls";
import { Fold, unfold } from "@/ui/fold";
import { Icon, type IconName } from "@/ui/icon";
import { Loaded } from "@/ui/loaded";
import { PageHeader } from "@/features/help/client/page-header";
import { Near } from "@/features/search/client/near";
import { focusSoon, rescueFocus } from "@/ui/rescue-focus";
import { hasDraft, useDraft } from "@/ui/use-draft";
import { leaveFor, useKept } from "@/ui/use-kept";
import { useReady } from "@/ui/use-ready";
import { useResource } from "@/ui/use-resource";
import { isWebAddress, type Highlight, kindLabel, KINDS, type Note, type NoteKind } from "../shared/notes";
import { NoteCover, sourceLine, workOf } from "./note-card";
import { EMPTY_NOTE, NoteForm, noteValues, type NoteValues } from "./note-form";
import { Passage } from "./passage";

/** Another address is another Note, so nothing of the one before it stays. */
export function NewNotePage() {
  return <NewNote key={useSearchParams().toString()} />;
}

function NewNote() {
  const ready = useReady();
  const router = useRouter();
  const search = useSearchParams();
  const bookId = search.get("book");
  const kind = KINDS.find((option) => option.value === search.get("kind"))?.value ?? "thought";
  const book = useResource<Book>(bookId ? `/books/${bookId}` : null);
  const picked = book.data && {
    id: book.data.id,
    title: book.data.title,
    author: book.data.author,
    medium: book.data.medium,
  };
  const draftKey = `note:new:${bookId ?? ""}:${kind}`;
  /** What the last Note leaves for the next one. Text typed after it brings it back with it. */
  const [next, setNext] = useKept<Partial<NoteValues> | null>(`${draftKey}:next`, null);
  const [isFollowing, setFollowing] = useState(() => hasDraft(draftKey));
  const [saved, setSaved] = useState<Note | null>(null);
  // Coming back with nothing typed is a new start.
  useEffect(() => {
    if (!hasDraft(draftKey)) leaveFor(`${draftKey}:next`, null);
  }, [draftKey]);
  const form = (
    <>
      <Notice>
        {saved && (
          <>
            Saved. <Link href={`/notes/${saved.id}`}>Open it</Link> or write the next one.
          </>
        )}
      </Notice>
      <NoteForm
        draftKey={draftKey}
        initial={{
          ...EMPTY_NOTE,
          kind: kind satisfies NoteKind,
          source: kind === "quote" && picked ? picked : null,
          books: kind !== "quote" && picked ? [picked] : [],
          ...(isFollowing && next),
        }}
        onSaving={() => setSaved(null)}
        onSaved={(note) => {
          setNext(null);
          router.replace(`/notes/${note.id}`);
        }}
        onAnother={(note, kept) => {
          setSaved(note);
          setNext(kept);
          setFollowing(true);
        }}
      />
    </>
  );
  return (
    <>
      <PageHeader
        title="New Note"
        icon={iconFor("/notes")}
        help="notes"
        back={bookId ? `/library/${bookId}` : "/notes"}
      />
      {bookId ? (
        <Loaded resource={book} what="this work">
          {() => form}
        </Loaded>
      ) : (
        ready && form
      )}
    </>
  );
}

export function NotePageView({ id }: { id: string }) {
  const resource = useResource<Note>(`/notes/${id}`);
  return (
    <>
      <PageTop back={<BackLink home="/notes" />} />
      <Loaded resource={resource} what="this Note">
        {(note) => <Detail note={note} onChange={resource.set} onReload={resource.reload} />}
      </Loaded>
    </>
  );
}

interface DetailProps {
  note: Note;
  onChange: (note: Note) => void;
  onReload: () => Promise<void>;
}

/** A Quote is evidence. The reader's own words are a claim. */
const startOf = (note: Note, passage?: string): Start =>
  note.kind === "quote"
    ? {
        claim: "",
        evidence: [{ id: note.id, noteId: note.id, start: 0, end: note.text.length, text: note.text }],
      }
    : { claim: passage || asClaim(note.text) };

function Detail({ note, onChange, onReload }: DetailProps) {
  /** A slow reply about tags must not bring back the Note from before a later change. */
  const latest = useRef(note);
  useEffect(() => {
    latest.current = note;
  }, [note]);
  const [reflecting, setReflecting] = useState<Start | null>(null);
  const [asked, setAsked] = useState<Challenge | null>(null);
  /** The highlight a question began from. It becomes the evidence if the reader writes about it. */
  const highlight = useRef<NonNullable<Start["evidence"]>[number] | null>(null);
  const [editing, setEditing] = useState(false);
  const [isAdding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const edited = useRef(false);
  useEffect(() => {
    // The form that held focus is gone, so continue from the top of the Note.
    if (edited.current && !editing) heading.current?.focus();
    if (editing) form.current?.querySelector<HTMLElement>("textarea")?.focus();
    edited.current = editing;
  }, [editing]);
  const [selecting, setSelecting] = useState<"new" | Highlight | null>(null);
  /** The list of links begins with its question, only the first time it shows. */
  const [isLinking, setLinking] = useState(false);
  const [opened, setOpened] = useState<ReadonlySet<Addition>>(new Set());
  const run = async (work: () => Promise<Note>, done: string) => {
    setLinking(false);
    setError(null);
    setNotice(null);
    try {
      onChange(await work());
      setNotice(done);
      return true;
    } catch (reason) {
      setError(messageOf(reason));
      // Show the newer version beside what the reader typed, which stays in its form.
      if (reason instanceof ApiError && reason.code === "stale_revision") await onReload();
      return false;
    }
  };
  const actions = useRef<HTMLDivElement>(null);
  const move = async (name: "trash" | "restore", done: string) => {
    if (!(await run(() => api<Note>("POST", `/notes/${note.id}/${name}`), done))) return;
    // The button that was pressed is gone. The one that takes it back is in its place.
    rescueFocus(() => actions.current?.querySelector(name === "trash" ? "button" : "button:last-of-type"));
  };
  const unplaced = note.highlights.filter((item) => item.unplaced).length;
  /** The section stays for this visit, also when nothing was added after all. */
  const show = (section: Addition) => setOpened((now) => new Set([...now, section]));
  const reflect = (start: Start | null) => {
    if (start) show("reflections");
    // The Note itself is the claim or the first evidence, unless the reader chose a highlight. A Quote is somebody
    // else's words, so the claim about it is left to the reader.
    const marked = highlight.current?.text === start?.claim ? highlight.current : null;
    if (!start?.question || start.evidence) setReflecting(start);
    else if (marked) setReflecting({ ...start, claim: "", evidence: [marked] });
    else setReflecting({ ...start, ...startOf(note, start.claim) });
  };
  const openSection = (what: Addition) => {
    if (what === "highlight") return setSelecting("new");
    const section = what === "challenge" ? "reflections" : what;
    show(section);
    if (section === "tags") focusSoon("[data-tag-name]");
    if (section === "links") {
      setLinking(true);
      unfold("linked-writing");
    }
    if (section === "reflections") unfold("reflections");
    if (what === "reflections") reflect({});
    if (what === "challenge") {
      setAsked(challenge(materialOf(note), MAX_CLAIM));
      focusSoon("[data-question]");
    }
  };
  return (
    <>
      <PageHeader
        title={kindLabel(note.kind)}
        icon={iconFor("/notes")}
        headingRef={heading}
        joined
        actions={
          !editing && (
            <div ref={actions} className="row">
              {note.trashed ? (
                <Button onClick={() => void move("restore", "This Note is restored.")}>Restore</Button>
              ) : (
                <>
                  <Button
                    onClick={() => {
                      setNotice(null);
                      setLinking(false);
                      setEditing(true);
                    }}
                  >
                    Edit
                  </Button>
                  <Button icon="trash" iconOnly="Move to Trash" onClick={() => void move("trash", "")} />
                </>
              )}
            </div>
          )
        }
      />
      {note.trashed && (
        <Message tone="warn">
          This Note is in Trash. Its tags, highlights and links stay with it
          {note.essays.some((essay) => essay.cites) && ", and essays keep the words they cite"}.
        </Message>
      )}
      <Notice>{notice}</Notice>
      {error && <Message tone="bad">{error}</Message>}
      {editing ? (
        <div ref={form}>
          <NoteForm
            draftKey={`note:${note.id}`}
            initial={noteValues(note)}
            note={note}
            onSaved={(next) => {
              onChange(next);
              setEditing(false);
              const moved = next.highlights.some((item) => item.unplaced);
              setNotice(moved ? "Saved. Some highlights need a new place." : "Saved.");
            }}
            onCancel={() => setEditing(false)}
            onReload={onReload}
          />
        </div>
      ) : (
        <article className="panel note-body" aria-label={kindLabel(note.kind)}>
          <NoteCover kind={note.kind} work={workOf(note)} size="small" />
          <div className="stack">
            {note.kind === "link" && (
              <p>
                {note.url && isWebAddress(note.url) ? (
                  <>
                    <a className="address" href={note.url} target="_blank" rel="noreferrer">
                      {note.url}
                    </a>{" "}
                    <span className="small quiet">Opens a website</span>
                  </>
                ) : (
                  <span className="address">{note.url}</span>
                )}
              </p>
            )}
            {note.kind === "link" && note.url && isWebAddress(note.url) && !note.trashed && (
              <div>
                <Button icon="plus" onClick={() => setAdding(true)}>
                  Add as an article
                </Button>
                <AddBook open={isAdding} onClose={() => setAdding(false)} link={note.url} />
              </div>
            )}
            {note.text &&
              (note.kind === "quote" ? (
                <blockquote className="serif prose quote-text" dir="auto">
                  <Marked text={note.text} highlights={note.highlights.filter((item) => !item.unplaced)} />
                </blockquote>
              ) : (
                <p className="prose" dir="auto">
                  {note.text}
                </p>
              ))}
            <p className="small quiet">
              {[
                sourceLine(note),
                note.edition?.label,
                note.happenedOn && `Happened ${shownDate(note.happenedOn)}`,
                `Recorded ${shownDay(note.createdAt)}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {note.commentary && (
              <section className="stack-tight" aria-label="Your thoughts">
                <h2 className="small">Your thoughts</h2>
                <p className="prose" dir="auto">
                  {note.commentary}
                </p>
              </section>
            )}
          </div>
        </article>
      )}
      {!editing && !note.trashed && <AddRow note={note} opened={opened} onOpen={openSection} />}
      {!editing && note.kind === "quote" && (
        <Highlights
          note={note}
          unplaced={unplaced}
          run={run}
          error={error}
          selecting={selecting}
          onSelecting={setSelecting}
          onChallenge={({ id, start, end, text }) => {
            highlight.current = { id, noteId: note.id, start, end, text };
            show("reflections");
            unfold("reflections");
            setAsked(challenge({ selected: text, texts: [] }, MAX_CLAIM));
            focusSoon("[data-question]");
          }}
        />
      )}
      {!editing && <Uses note={note} />}
      {!editing && (note.tags.length > 0 || opened.has("tags")) && (
        <TagEditor
          key={note.id}
          kind="notes"
          id={note.id}
          tags={note.tags}
          readOnly={note.trashed}
          onChange={(tags) => {
            // Removing the last tag keeps the box, so focus and the next tag have a place.
            show("tags");
            onChange({ ...latest.current, tags });
          }}
        />
      )}
      {!editing && !note.trashed && (
        <>
          <Near key={note.revision} kind="note" id={note.id} />
          {(note.hasLinks || opened.has("links")) && (
            <Fold id="linked-writing" title="Linked writing">
              <LinkedWriting kind="note" id={note.id} isPicking={isLinking} />
            </Fold>
          )}
          {(note.hasReflections || opened.has("reflections")) && (
            <Fold id="reflections" title="Reflections">
              <Reflections
                from={{ kind: "note", id: note.id }}
                material={() => materialOf(note)}
                words={note.kind === "quote" ? "The Quote says" : "You wrote"}
                asked={[asked, setAsked]}
                form={[reflecting, reflect]}
              />
            </Fold>
          )}
        </>
      )}
    </>
  );
}

const materialOf = (note: Note) => ({ texts: [note.text ?? ""] });

/** Where this Note is used: what it is from or about, and the essays with it. */
function Uses({ note }: { note: Note }) {
  const books = [...(note.source ? [note.source] : []), ...note.books];
  if (!books.length && !note.essays.length) return null;
  return (
    <div className="grid">
      {books.length > 0 && (
        <section className="stack-tight" aria-label="From your library">
          <h2 className="small">From your library</h2>
          <ul className="stack-tight">
            {books.map((book, index) => (
              <li key={`${book.id}-${index}`}>
                <Link href={`/library/${book.id}`}>{bookLabel(book)}</Link>
                {index === 0 && note.source && <span className="small quiet"> Source</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {note.essays.length > 0 && (
        <section className="stack-tight" aria-label="Essays">
          <h2 className="small">Essays</h2>
          <ul className="stack-tight">
            {note.essays.map((essay) => (
              <li key={essay.id}>
                <Link href={`/essays/${essay.id}`}>{displayTitle(essay.title)}</Link>
                <span className="small quiet"> {essay.cites ? "Cites this" : "Began here"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

type Addition = "highlight" | "tags" | "links" | "reflections" | "challenge";

interface AddRowProps {
  note: Note;
  /** Sections the reader opened on this visit. */
  opened: ReadonlySet<Addition>;
  onOpen: (what: Addition) => void;
}

/** One row for everything this Note does not have yet. What it has shows below in a section of its own. */
function AddRow({ note, opened, onOpen }: AddRowProps) {
  const hasReflections = note.hasReflections || opened.has("reflections");
  const additions: { what: Addition; label: string; icon: IconName; isThere: boolean }[] = [
    {
      what: "highlight",
      label: "Highlight words",
      icon: "highlight",
      isThere: note.kind !== "quote" || note.highlights.length > 0,
    },
    { what: "tags", label: "Add a tag", icon: "tag", isThere: note.tags.length > 0 || opened.has("tags") },
    { what: "links", label: "Link writing", icon: "link", isThere: note.hasLinks || opened.has("links") },
    {
      what: "reflections",
      label: hasDraft(newKey({ kind: "note", id: note.id }))
        ? "Continue your reflection"
        : "Write a reflection",
      icon: "reflect",
      isThere: hasReflections,
    },
    { what: "challenge", label: "Challenge my thinking", icon: "challenge", isThere: hasReflections },
  ];
  const missing = additions.filter(({ isThere }) => !isThere);
  return (
    <div className="row add-row" role="group" aria-label="Add to this Note">
      {missing.map(({ what, label, icon }) => (
        <Button key={what} kind="quiet" icon={icon} onClick={() => onOpen(what)}>
          {label}
        </Button>
      ))}
      <Link className="button" data-kind="quiet" href={`/essays/new?note=${note.id}`}>
        <Icon name="essay" />
        Start an essay from this
      </Link>
    </div>
  );
}

/** Show a passage with its highlighted words marked. Overlapping highlights join into one mark. */
export function Marked({ text, highlights }: { text: string; highlights: Highlight[] }) {
  const edges = [...new Set([0, text.length, ...highlights.flatMap((item) => [item.start, item.end])])].sort(
    (a, b) => a - b,
  );
  const parts: { text: string; marked: boolean }[] = [];
  for (const [index, start] of edges.slice(0, -1).entries()) {
    const marked = highlights.some((item) => item.start <= start && item.end > start);
    const part = text.slice(start, edges[index + 1]);
    const last = parts.at(-1);
    if (last?.marked === marked) last.text += part;
    else parts.push({ text: part, marked });
  }
  return parts.map((part, index) => (part.marked ? <mark key={index}>{part.text}</mark> : part.text));
}

interface HighlightsProps {
  note: Note;
  unplaced: number;
  run: (work: () => Promise<Note>, done: string) => Promise<boolean>;
  error: string | null;
  /** What the next selection is for: a new highlight, or an existing one that needs a place. */
  selecting: "new" | Highlight | null;
  onSelecting: (target: "new" | Highlight | null) => void;
  onChallenge: (highlight: Highlight) => void;
}

function Highlights(props: HighlightsProps) {
  const { note, unplaced, run, error, selecting, onSelecting: setSelecting, onChallenge } = props;
  const create = useCreate(`highlight:new:${note.id}`);
  const draft = useDraft(`highlight:new:${note.id}`, { comment: "" });
  const { comment } = draft.value;
  const heading = useRef<HTMLHeadingElement>(null);
  const [missing, setMissing] = useState(false);
  const passage = useRef<HTMLTextAreaElement>(null);
  const close = () => {
    setSelecting(null);
    setMissing(false);
    setTried(false);
  };
  // The heading comes with the first highlight and goes with the last.
  const toHeading = () =>
    rescueFocus(() => heading.current ?? document.querySelector<HTMLElement>("main h1"));
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const confirm = async () => {
    if (busy) return;
    const { selectionStart: start, selectionEnd: end } = passage.current!;
    if (!note.text.slice(start, end).trim()) {
      setMissing(true);
      passage.current!.focus();
      return;
    }
    const place = { revision: note.revision, start, end };
    setBusy(true);
    const saved =
      selecting === "new"
        ? await run(
            () => create<Note>(`/notes/${note.id}/highlights`, { ...place, comment }),
            "Highlight saved. You can find and cite it on its own.",
          )
        : await run(
            () => api<Note>("PATCH", `/highlights/${(selecting as Highlight).id}`, { place }),
            "Highlight placed.",
          );
    setBusy(false);
    setTried(true);
    if (!saved) return;
    if (selecting === "new") draft.clear({ comment });
    close();
    toHeading();
  };
  return (
    <>
      {note.highlights.length > 0 && (
        <section className="stack" aria-labelledby="highlights-title">
          <div className="row row-between">
            <h2 id="highlights-title" ref={heading} tabIndex={-1}>
              Highlights
            </h2>
            {!note.trashed && (
              <Button icon="highlight" iconOnly="Highlight words" onClick={() => setSelecting("new")} />
            )}
          </div>
          {unplaced > 0 && (
            <Message tone="warn">
              {unplaced === 1 ? "One highlight needs" : `${unplaced} highlights need`} a new place, because
              the Quote changed. Until then it cannot be found or cited.
            </Message>
          )}
          <ul className="stack-tight">
            {note.highlights.map((item) => (
              <li key={item.id} className="card">
                <blockquote className="serif prose">{item.text}</blockquote>
                <HighlightComment item={item} readOnly={note.trashed} run={run} />
                {!note.trashed && (
                  <div className="row">
                    {item.unplaced && (
                      <Button
                        kind="primary"
                        aria-label={`Choose the place of: ${item.text}`}
                        onClick={() => setSelecting(item)}
                      >
                        Choose its place
                      </Button>
                    )}
                    {!item.unplaced && (
                      <Button
                        icon="challenge"
                        iconOnly={`Challenge my thinking about: ${item.text.slice(0, 60)}`}
                        onClick={() => onChallenge(item)}
                      />
                    )}
                    <Button
                      icon="trash"
                      iconOnly={`Remove highlight: ${item.text.slice(0, 60)}`}
                      onClick={() =>
                        void run(
                          () => api<Note>("DELETE", `/highlights/${item.id}`),
                          "Highlight removed. The Quote is unchanged.",
                        ).then(toHeading)
                      }
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <Dialog
        title={selecting === "new" ? "Highlight words" : "Choose the new place"}
        open={selecting !== null}
        onClose={close}
        busy={busy}
        wide
      >
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            void confirm();
          }}
        >
          {selecting === "new" && <HighlightDraft dirty={draft.dirty} discard={draft.clear} />}
          {selecting !== null && selecting !== "new" && (
            <p>
              It was: <q>{selecting.text}</q>
            </p>
          )}
          <Field
            label="Select the words"
            hint="Drag across the words, or use Shift with the arrow keys."
            error={missing ? "Select some words first." : null}
          >
            {(control) => (
              <Passage {...control} boxRef={passage} text={note.text} onSelect={() => setMissing(false)} />
            )}
          </Field>
          {selecting === "new" && (
            <Field label="Your thoughts about it">
              {(control) => (
                <textarea
                  {...control}
                  dir="auto"
                  maxLength={50_000}
                  value={comment}
                  onChange={(event) => draft.set({ comment: event.target.value })}
                />
              )}
            </Field>
          )}
          {tried && error && <Message tone="bad">{error}</Message>}
          <div className="row">
            <Button type="submit" kind="primary" busy={busy}>
              {selecting === "new" ? "Save highlight" : "Use these words"}
            </Button>
            <CancelButton busy={busy} />
          </div>
        </form>
      </Dialog>
    </>
  );
}

/** Tells the dialog around it about the comment on a new highlight. */
function HighlightDraft(props: { dirty: boolean; discard: () => void }) {
  useEntered(props);
  return null;
}

function HighlightComment(props: { item: Highlight; readOnly: boolean; run: HighlightsProps["run"] }) {
  const { item, readOnly, run } = props;
  const draft = useDraft(`highlight:${item.id}`, { comment: item.comment });
  const { comment } = draft.value;
  if (readOnly) return item.comment ? <p className="small prose">{item.comment}</p> : null;
  return (
    <form
      className="stack-tight"
      onSubmit={(event) => {
        event.preventDefault();
        const box = event.currentTarget.querySelector("textarea");
        void run(
          () => api<Note>("PATCH", `/highlights/${item.id}`, { comment, baseComment: item.comment }),
          "Saved.",
        ).then((ok) => {
          if (!ok) return;
          draft.clear({ comment });
          rescueFocus(() => box);
        });
      }}
    >
      <Field label="Your thoughts about it">
        {(control) => (
          <textarea
            {...control}
            dir="auto"
            rows={2}
            maxLength={50_000}
            value={comment}
            onChange={(event) => draft.set({ comment: event.target.value })}
          />
        )}
      </Field>
      {draft.outdated && (
        <p className="small" role="status">
          The saved thoughts changed elsewhere to: <q>{item.comment}</q> Saving replaces them.
        </p>
      )}
      {draft.dirty && (
        <div className="row">
          <Button type="submit">Save thoughts</Button>
          <span className="small quiet">Not saved yet</span>
        </div>
      )}
    </form>
  );
}
