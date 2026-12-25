"use client";

import { memo, useMemo, useState } from "react";
import { bookLabel, BookPicker, type PickedBook } from "@/features/library/client/book-picker";
import { TagChips } from "@/features/library/client/tags";
import { tagKey } from "@/features/library/shared/library";
import { kindName, wordsFor } from "@/features/library/shared/media";
import { messageOf } from "@/ui/api";
import { Button, Confirm, Dialog, Field, Message, useEntered } from "@/ui/controls";
import { type MenuItem } from "@/ui/menu";
import { rescueFocus } from "@/ui/rescue-focus";
import {
  type AddInput,
  changesIn,
  type ImportNote,
  type ImportWork,
  type OutReason,
  type Proposal,
  savedText,
} from "../shared/import";
import { fromType, TYPES, typeOf } from "../shared/sources";
import { ChangeMenu, Pick, useSelection } from "@/ui/selection";

const count = (total: number) => `${total} ${total === 1 ? "Note" : "Notes"}`;
const OUT: Record<Exclude<OutReason, "">, string> = {
  saved: "Left out. You already have this Note.",
  repeated: "Left out. The line beside it says the same.",
  unrelated: "Left out. It does not seem to belong to these notes.",
  heading: "Left out. No Note uses this heading.",
  named: "Left out. It only names the work you chose.",
  reader: "Left out.",
};

/** The button that was pressed is gone, so go on with the same Note. */
const focusNote = (id: string) =>
  rescueFocus(() => document.querySelector<HTMLElement>(`[data-note="${id}"] button`));

type Edit = (note: ImportNote) => Partial<ImportNote>;
interface ReviewProps {
  proposal: Proposal;
  /** The Notes were sent and no answer came. Until one does, they stay as they were sent. */
  isSent: boolean;
  onChange: (change: (now: Proposal) => Partial<Proposal>) => void;
  /** Which one of several sources this is, such as "Source 2 of 9". Null for a paste of its own. */
  place: string | null;
  /** Another source is ready to be reviewed after this one. */
  hasNext: boolean;
  onBack: () => void;
  onAdd: (input: AddInput) => Promise<void>;
}

/** Everything the paste became, in its order. Nothing is saved until the reader adds it. */
export function ReviewNotes(props: ReviewProps) {
  const { proposal, isSent, place, hasNext, onChange, onBack, onAdd } = props;
  const isSource = place !== null;
  const { works, notes, by } = proposal;
  const { chosen, ids, toggle, clear } = useSelection(
    notes.map(({ id, out }) => ({ id, isOut: out !== "" })),
  );
  const [editing, setEditing] = useState<string | null>(null);
  const [picking, setPicking] = useState<ReadonlySet<string> | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const coming = notes.filter(({ out }) => !out);
  const edit = (ids: ReadonlySet<string>, change: Edit) =>
    onChange((now) => ({
      notes: now.notes.map((note) => (ids.has(note.id) ? { ...note, ...change(note) } : note)),
    }));
  const editOne = (id: string, change: Edit) => edit(new Set([id]), change);
  /** Each paragraph becomes a Quote of its own. The first keeps the comment. */
  const divide = (id: string) => {
    onChange((now) => ({
      notes: now.notes.flatMap((note) => {
        if (note.id !== id) return [note];
        const [texts, mended] = [note.text.split("\n"), note.repaired?.split("\n")];
        const first = texts.findIndex((text) => text.trim());
        return texts.flatMap((text, index) => {
          if (!text.trim()) return [];
          const repaired = mended?.[index] ?? text;
          return [
            {
              ...note,
              id: index === first ? id : crypto.randomUUID(),
              text,
              repaired: repaired === text ? null : repaired,
              comment: index === first ? note.comment : "",
              checks: [],
            },
          ];
        });
      }),
    }));
    focusNote(id);
  };
  const affected = notes.filter(({ id }) => ids.has(id));
  /** Without a choice, a Note that came in left out, such as one the library has, stays out while others return. */
  const putBack = () => {
    const isOwn = !chosen.size && affected.some(({ out }) => out === "reader");
    edit(ids, ({ out }) => (isOwn && out !== "reader" ? {} : { out: "" }));
  };
  const isUsed = (index: number) => coming.some(({ work }) => work === index);
  const all: MenuItem[] = [
    { label: "Make Quotes", icon: "quote", onSelect: () => edit(ids, () => ({ kind: "quote" })) },
    { label: "Make Thoughts", onSelect: () => edit(ids, () => ({ kind: "thought" })) },
    ...works.map(({ title }, index) => ({
      label: `From ${title}`,
      divided: index === 0,
      onSelect: () => edit(ids, () => ({ work: index })),
    })),
    { label: "From another work in your library", divided: !works.length, onSelect: () => setPicking(ids) },
    { label: "From no work", onSelect: () => edit(ids, () => ({ work: null })) },
    ...(affected.some(({ repaired }) => repaired !== null)
      ? [
          {
            label: "Use the suggested repairs",
            divided: true,
            onSelect: () => edit(ids, () => ({ isRepaired: true })),
          },
          { label: "Keep the text as pasted", onSelect: () => edit(ids, () => ({ isRepaired: false })) },
        ]
      : []),
    ...(affected.some(({ suggested }) => suggested.length)
      ? [
          {
            label: "Remove suggested tags",
            divided: true,
            onSelect: () => edit(ids, () => ({ suggested: [] })),
          },
        ]
      : []),
    ...(affected.some(({ out }) => out) ? [{ label: "Put back", divided: true, onSelect: putBack }] : []),
    {
      label: "Leave out",
      divided: true,
      onSelect: () => edit(ids, ({ out }) => ({ out: out || "reader" })),
    },
  ];
  const add = async () => {
    if (!coming.length) return setError("Every Note is left out. Put one back first.");
    setBusy(true);
    setError(null);
    try {
      await onAdd({
        works: works.map(({ title, author, medium, kind, book, isFinished }) => ({
          title,
          author,
          medium,
          kind: kind ?? null,
          status: isFinished ? ("finished" as const) : ("unread" as const),
          bookId: book?.id ?? null,
        })),
        notes: coming.map((note) => ({
          id: note.id,
          kind: note.kind,
          text: wordsOf(note),
          comment: note.comment,
          speaker: note.speaker,
          work: note.work,
          chapter: note.chapter,
          page: note.page,
          tags: tagsOf(note),
        })),
      });
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  const edited = notes.find(({ id }) => id === editing);
  return (
    <div className="stack">
      <div className="stack" inert={isSent}>
        <p>
          {place && `${place}. `}
          {by
            ? `${by} sorted your notes. `
            : isSource
              ? "Your notes were split without a model. "
              : "Your notes were split at empty lines. "}
          {coming.length < notes.length && `${count(notes.length - coming.length)} left out. `}
          Change what is not right, then add them.
        </p>
        <div>
          <Button onClick={() => setIsLeaving(true)}>
            {isSource ? "Back to your sources" : "Back to the text"}
          </Button>
        </div>
        {works.some((_, index) => isUsed(index)) && (
          <section className="stack-tight" aria-labelledby="import-works">
            <h2 id="import-works">Works</h2>
            <ul className="stack-tight" role="list">
              {works.map((work, index) =>
                isUsed(index) ? (
                  <WorkRow
                    key={index}
                    work={work}
                    onChange={(next) => {
                      onChange((now) => ({ works: now.works.map((one, at) => (at === index ? next : one)) }));
                    }}
                  />
                ) : null,
              )}
            </ul>
          </section>
        )}
        <ol className="stack import-notes" role="list" aria-label="Your notes">
          {notes.map((note, index) => (
            <NoteCard
              key={note.id}
              note={note}
              number={index + 1}
              work={note.work === null ? null : works[note.work]!}
              isChosen={chosen.has(note.id)}
              onToggle={toggle}
              onEdit={setEditing}
              onChange={editOne}
              onDivide={divide}
            />
          ))}
        </ol>
      </div>
      <div className="import-bar row" role="group" aria-label="Import">
        <Button kind="primary" busy={busy} onClick={() => void add()}>
          {busy
            ? "Adding…"
            : isSent
              ? "Try again"
              : `Add ${count(coming.length)}${hasNext ? " and go on" : ""}`}
        </Button>
        {!isSent && <ChangeMenu total={chosen.size} items={all} onClear={clear} />}
        {error && <Message tone="bad">{error}</Message>}
        {isSent && !busy && (
          <p className="small">
            It is not clear whether these were added. Try again to find out. Nothing is added twice.
          </p>
        )}
      </div>
      <Dialog title="Edit this Note" open={edited !== undefined} onClose={() => setEditing(null)}>
        {edited && (
          <EditNote
            key={edited.id}
            note={edited}
            works={works}
            onSave={(change) => {
              editOne(edited.id, () => change);
              setEditing(null);
            }}
          />
        )}
      </Dialog>
      <BookPicker
        title="Where are these from?"
        open={picking !== null}
        single
        picked={[]}
        onClose={() => setPicking(null)}
        onPick={([book]) => {
          const targets = picking!;
          onChange((now) => {
            const known = now.works.findIndex((work) => work.book?.id === book!.id);
            const { title, author, medium } = book!;
            return {
              works: known < 0 ? [...now.works, { title, author, medium, book: book! }] : now.works,
              notes: now.notes.map((note) =>
                targets.has(note.id) ? { ...note, work: known < 0 ? now.works.length : known } : note,
              ),
            };
          });
        }}
      />
      <Confirm
        title={isSource ? "Go back to your sources?" : "Go back to the text?"}
        open={isLeaving}
        action="Go back"
        tone="primary"
        cancel="Keep reviewing"
        onClose={() => setIsLeaving(false)}
        onConfirm={onBack}
      >
        <p>
          Your changes to these Notes are dropped.{" "}
          {isSource ? "You can review them again as they were sorted." : "The text you pasted stays."}
        </p>
      </Confirm>
    </div>
  );
}

const wordsOf = ({ text, repaired, isRepaired }: ImportNote) => (isRepaired ? (repaired ?? text) : text);
const tagsOf = ({ tags, suggested }: ImportNote) => [
  ...new Map([...tags, ...suggested].map((name) => [tagKey(name), name])).values(),
];

/** The library's title or author is not the one in the notes. The reader should see both. */
const isNamedOtherwise = (work: ImportWork, book: PickedBook) =>
  tagKey(work.title) !== tagKey(book.title) ||
  (work.author !== "" && tagKey(work.author) !== tagKey(book.author));

function WorkRow({ work, onChange }: { work: ImportWork; onChange: (work: ImportWork) => void }) {
  const [open, setOpen] = useState<"pick" | "edit" | null>(null);
  const [draft, setDraft] = useState(work);
  return (
    <li className="row">
      <span>
        <strong>{bookLabel(work.book ?? work)}</strong>
        <span className="small quiet">
          {" · "}
          {work.book ? wordsFor(work.book.medium).label : kindName(work.medium, work.kind ?? null)}
          {" · "}
          {work.book ? "In your library" : "Will be added to your library"}
          {work.book && isNamedOtherwise(work, work.book) && ` · Your notes say ${bookLabel(work)}`}
        </span>
      </span>
      <Button aria-label={`Choose from your library: ${work.title}`} onClick={() => setOpen("pick")}>
        Choose from your library
      </Button>
      {!work.book && (
        <Button
          aria-label={`Edit ${work.title}`}
          onClick={() => {
            setDraft(work);
            setOpen("edit");
          }}
        >
          Edit
        </Button>
      )}
      {!work.book && (
        <label className="row">
          <input
            type="checkbox"
            aria-label={`${wordsFor(work.medium).status.finished}: ${work.title}`}
            checked={work.isFinished ?? false}
            onChange={(event) => onChange({ ...work, isFinished: event.target.checked })}
          />
          <span>{wordsFor(work.medium).status.finished}</span>
        </label>
      )}
      <BookPicker
        title="Which work is this?"
        open={open === "pick"}
        single
        picked={work.book ? [work.book] : []}
        onClose={() => setOpen(null)}
        onPick={([book]) => onChange({ ...work, book: book! })}
      />
      <Dialog title="Edit this work" open={open === "edit"} onClose={() => setOpen(null)}>
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            onChange(draft);
            setOpen(null);
          }}
        >
          <Field label="Title">
            {(control) => (
              <input
                {...control}
                required
                maxLength={300}
                value={draft.title}
                onChange={(event) => setDraft({ ...draft, title: event.target.value })}
              />
            )}
          </Field>
          <Field label="Author or maker">
            {(control) => (
              <input
                {...control}
                maxLength={300}
                value={draft.author}
                onChange={(event) => setDraft({ ...draft, author: event.target.value })}
              />
            )}
          </Field>
          <Field label="What it is">
            {(control) => (
              <select
                {...control}
                value={typeOf({ medium: draft.medium, kind: draft.kind ?? null })}
                onChange={(event) => {
                  const { medium, kind } = fromType(event.target.value);
                  setDraft({ ...draft, medium: medium!, kind });
                }}
              >
                {TYPES.filter(({ value }) => value).map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <div>
            <Button type="submit" kind="primary">
              Save
            </Button>
          </div>
        </form>
      </Dialog>
    </li>
  );
}

interface CardProps {
  note: ImportNote;
  number: number;
  work: ImportWork | null;
  isChosen: boolean;
  onToggle: (id: string, isRange: boolean) => void;
  onEdit: (id: string) => void;
  onChange: (id: string, change: Edit) => void;
  onDivide: (id: string) => void;
}

function NoteCard({ note, number, work, isChosen, onToggle, onEdit, onChange, onDivide }: CardProps) {
  const {
    id,
    kind,
    text,
    repaired,
    isRepaired,
    out,
    comment,
    speaker,
    chapter,
    page,
    tags,
    suggested,
    checks,
  } = note;
  const isQuote = kind === "quote";
  const from = [
    work && (work.book ?? work).title,
    isQuote && chapter,
    isQuote && page && `p. ${page}`,
    isQuote && speaker,
  ].filter(Boolean);
  const paragraphs = wordsOf(note)
    .split("\n")
    .filter((words) => words.trim());
  return (
    <li className="panel stack-tight import-note" data-out={out ? "" : undefined} data-note={id}>
      <div className="row row-between">
        <label className="row">
          <Pick isChosen={isChosen} onToggle={(isRange) => onToggle(id, isRange)} />
          <span>
            <span className="visually-hidden">Select Note {number}: </span>
            <strong>{isQuote ? "Quote" : "Thought"}</strong>
            {from.length > 0 && <span className="small quiet"> · {from.join(" · ")}</span>}
          </span>
        </label>
        <span className="row">
          <Button aria-label={`Edit Note ${number}`} onClick={() => onEdit(id)}>
            Edit
          </Button>
          <Button
            aria-label={`${out ? "Put back" : "Leave out"} Note ${number}`}
            onClick={() => onChange(id, () => ({ out: out ? "" : "reader" }))}
          >
            {out ? "Put back" : "Leave out"}
          </Button>
        </span>
      </div>
      {out && <p className="small">{OUT[out]}</p>}
      {isQuote && comment && <p className="small quiet">{comment}</p>}
      {repaired === null || isRepaired ? (
        <p className={isQuote ? "serif import-words" : "import-words"}>{savedText(note, wordsOf(note))}</p>
      ) : (
        <Repairs text={savedText(note, text)} repaired={savedText(note, repaired)} isQuote={isQuote} />
      )}
      {tags.length + suggested.length > 0 && (
        <ul className="row" role="list" aria-label={`Tags of Note ${number}`}>
          {tags.map((tag) => (
            <li key={`own ${tag}`} className="badge">
              {tag}
            </li>
          ))}
          {suggested.map((tag) => (
            <li key={tag} className="badge import-suggested">
              {tag}
              <button
                type="button"
                className="badge-remove"
                aria-label={`Remove suggested tag ${tag} from Note ${number}`}
                onClick={() => {
                  onChange(id, (now) => ({ suggested: now.suggested.filter((one) => one !== tag) }));
                  focusNote(id);
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {!out && checks.length > 0 && <p className="small import-check">{checks.join(" ")}</p>}
      {!out && repaired !== null && (
        <label className="row small">
          <input
            type="checkbox"
            checked={isRepaired}
            onChange={(event) => {
              const { checked } = event.target;
              onChange(id, () => ({ isRepaired: checked }));
            }}
          />
          Use the suggested repairs<span className="visually-hidden"> in Note {number}</span>
        </label>
      )}
      {!out && isQuote && paragraphs.length > 1 && (
        <div>
          <Button
            aria-label={`Divide Note ${number} into ${paragraphs.length} Quotes`}
            onClick={() => onDivide(id)}
          >
            Divide into {paragraphs.length} Quotes
          </Button>
        </div>
      )}
    </li>
  );
}

/** The words as pasted, with what each repair would change. */
const Repairs = memo(function Repairs(props: { text: string; repaired: string; isQuote: boolean }) {
  const { text, repaired, isQuote } = props;
  const changes = useMemo(() => changesIn(text, repaired), [text, repaired]);
  return (
    <p className={isQuote ? "serif import-words" : "import-words"}>
      {changes.map(({ text: words, kind }, index) =>
        kind === "old" ? (
          <del key={index}>{words}</del>
        ) : kind === "new" ? (
          <ins key={index}>{words}</ins>
        ) : (
          words
        ),
      )}
    </p>
  );
});

interface EditProps {
  note: ImportNote;
  works: ImportWork[];
  onSave: (change: Partial<ImportNote>) => void;
}

function EditNote({ note, works, onSave }: EditProps) {
  const [first] = useState({ ...note, text: wordsOf(note), tags: tagsOf(note) });
  const [value, setValue] = useState(first);
  const [tag, setTag] = useState("");
  useEntered({ dirty: tag !== "" || JSON.stringify(value) !== JSON.stringify(first) });
  const set = (change: Partial<ImportNote>) => setValue((now) => ({ ...now, ...change }));
  const isQuote = value.kind === "quote";
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        const { kind, text, comment, speaker, chapter, page, work } = value;
        const name = tag.trim();
        const tags = name ? [...value.tags, name] : value.tags;
        const isSame = text === wordsOf(note);
        onSave({
          kind,
          comment,
          speaker,
          chapter,
          page,
          work,
          tags,
          suggested: [],
          checks: [],
          // Words the reader typed are what they want. The repairs were for the old ones.
          ...(isSame ? {} : { text, repaired: null, isRepaired: false }),
        });
      }}
    >
      <Field label="Kind">
        {(control) => (
          <select
            {...control}
            value={value.kind}
            onChange={(event) => set({ kind: event.target.value as ImportNote["kind"] })}
          >
            <option value="quote">Quote</option>
            <option value="thought">Thought</option>
          </select>
        )}
      </Field>
      <Field label={isQuote ? "The words" : "Your thought"}>
        {(control) => (
          <textarea
            {...control}
            rows={8}
            required
            value={value.text}
            onChange={(event) => set({ text: event.target.value })}
          />
        )}
      </Field>
      {(isQuote || value.comment) && (
        <Field
          label={isQuote ? "Your thoughts about it" : "More of your thought"}
          hint={isQuote ? undefined : "A Thought has no comment, so this goes at its end."}
        >
          {(control) => (
            <textarea
              {...control}
              rows={2}
              value={value.comment}
              onChange={(event) => set({ comment: event.target.value })}
            />
          )}
        </Field>
      )}
      <Field label="Work">
        {(control) => (
          <select
            {...control}
            value={value.work ?? ""}
            onChange={(event) => set({ work: event.target.value === "" ? null : Number(event.target.value) })}
          >
            <option value="">None</option>
            {works.map((work, index) => (
              <option key={index} value={index}>
                {bookLabel(work.book ?? work)}
              </option>
            ))}
          </select>
        )}
      </Field>
      {(isQuote || value.chapter || value.page || value.speaker) && (
        <div className="grid">
          <Field label="Chapter" hint={isQuote ? undefined : "Goes at the start of your thought."}>
            {(control) => (
              <input
                {...control}
                maxLength={200}
                value={value.chapter}
                onChange={(event) => set({ chapter: event.target.value })}
              />
            )}
          </Field>
          <Field label="Page">
            {(control) => (
              <input
                {...control}
                maxLength={200}
                value={value.page}
                onChange={(event) => set({ page: event.target.value })}
              />
            )}
          </Field>
          <Field label="Who said it" hint="Only when it is not the author.">
            {(control) => (
              <input
                {...control}
                maxLength={200}
                value={value.speaker}
                onChange={(event) => set({ speaker: event.target.value })}
              />
            )}
          </Field>
        </div>
      )}
      <TagChips
        tags={value.tags}
        text={tag}
        onText={setTag}
        onChange={(tags, text) => {
          set({ tags });
          if (text !== undefined) setTag(text);
        }}
      />
      <div>
        <Button type="submit" kind="primary">
          Save
        </Button>
      </div>
    </form>
  );
}
