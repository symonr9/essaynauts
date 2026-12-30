"use client";

import { memo, type ReactNode, useMemo, useState } from "react";
import { bookLabel, BookPicker, type PickedBook } from "@/features/library/client/book-picker";
import { TagChips, withTags } from "@/features/library/client/tags";
import { tagKey } from "@/features/library/shared/library";
import { kindName, wordsFor } from "@/features/library/shared/media";
import { messageOf } from "@/ui/api";
import { Button, Confirm, Dialog, Field, Message } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { type MenuItem } from "@/ui/menu";
import { rescueFocus } from "@/ui/rescue-focus";
import {
  type AddInput,
  changesIn,
  type ImportNote,
  type ImportWork,
  isComing,
  MOST_REVIEWED,
  type OutReason,
  type Proposal,
  savedText,
  TOO_MANY,
} from "../shared/import";
import { fromType, TYPES, typeOf } from "../shared/sources";
import { ChangeMenu, Pick, useSelection } from "@/ui/selection";
import { TagNotes, withChange } from "./tag-notes";

const count = (total: number) => `${total} ${total === 1 ? "note" : "notes"}`;
const OUT: Record<Exclude<OutReason, "">, string> = {
  saved: "Left out: you already have this note",
  repeated: "Left out: it repeats the note next to it",
  unrelated: "Left out: it doesn’t look like part of your notes",
  heading: "Left out: no notes under this heading",
  named: "Left out: it’s just the title",
  copied: "Left out: copied from the Bible",
  reader: "Left out.",
};

/** The button that was pressed is gone, so go on with the same Note. */
const focusNote = (id: string) =>
  rescueFocus(() => document.querySelector<HTMLElement>(`[data-note="${id}"] button`));

/** What the reader decided about a Note. */
type Decision = "todo" | "in" | "out";
const decisionOf = (note: ImportNote): Decision => (!isComing(note) ? "out" : note.isIn ? "in" : "todo");
const SHOWN: { value: Decision | "all"; label: string; empty: string }[] = [
  { value: "all", label: "All", empty: "" },
  { value: "todo", label: "Not reviewed", empty: "You’ve reviewed every note." },
  { value: "in", label: "Kept", empty: "Nothing yet. Choose Keep on the notes you want." },
  { value: "out", label: "Left out", empty: "You haven’t left anything out." },
];
const putIn: Edit = () => ({ out: "", isIn: true });
const leaveOut: Edit = ({ out }) => ({ out: out || "reader", isIn: undefined });
/** What the app left out for a reason comes back only when the reader wants it. */
const putBack: Edit = ({ out }) => ({ out: "", isIn: out !== "reader" || undefined });

type Edit = (note: ImportNote) => Partial<ImportNote>;
interface ReviewProps {
  proposal: Proposal;
  /** The Notes were sent and no answer came, or another tab has them. They stay as they are. */
  isSent: boolean;
  /** Another tab has this review. */
  isMoved: boolean;
  /** Whether the changes are saved. */
  state: ReactNode;
  /** How many of its Notes were added before. */
  added: number;
  onChange: (change: (now: Proposal) => Partial<Proposal>) => void;
  /** Which one of several sources this is, such as "Source 2 of 9". Null for a paste of its own. */
  place: string | null;
  /** Another source is ready to be reviewed after this one. */
  hasNext: boolean;
  onLeave: () => void;
  onText: (() => void) | null;
  onAdd: (input: AddInput) => Promise<void>;
}

/** Everything the paste became, in its order. No Note is in the library until the reader adds it. */
export function ReviewNotes(props: ReviewProps) {
  const { proposal, isSent, isMoved, state, added, place, hasNext, onChange, onLeave, onText, onAdd } = props;
  const isSource = place !== null;
  const { works, notes, by } = proposal;
  const [show, setShow] = useState<Decision | "all">("all");
  const shown = notes.flatMap((note, index) =>
    show === "all" || decisionOf(note) === show ? [{ note, number: index + 1 }] : [],
  );
  const { chosen, ids, toggle, choose, clear } = useSelection(
    shown.map(({ note }) => ({ id: note.id, isOut: !isComing(note) })),
  );
  const [editing, setEditing] = useState<string | null>(null);
  const [picking, setPicking] = useState<ReadonlySet<string> | null>(null);
  const [tagging, setTagging] = useState<ReadonlySet<string> | null>(null);
  /** What the last change of many Notes did. The turn makes the same words news again. */
  const [done, setDone] = useState({ text: "", turn: 0 });
  const say = (text: string) => setDone(({ turn }) => ({ text, turn: turn + 1 }));
  const [isLeaving, setIsLeaving] = useState(false);
  const [busy, setBusy] = useState<"in" | "all" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const coming = notes.filter(isComing);
  const totals = { all: notes.length, todo: 0, in: 0, out: 0 };
  for (const note of notes) totals[decisionOf(note)]++;
  /** With some Notes put in and others not looked at, the reader can add the first ones now. */
  const isPart = totals.in > 0 && totals.todo > 0;
  const edit = (ids: ReadonlySet<string>, change: Edit) =>
    onChange((now) => ({
      notes: now.notes.map((note) => (ids.has(note.id) ? { ...note, ...change(note) } : note)),
    }));
  const editOne = (id: string, change: Edit) => {
    edit(new Set([id]), change);
    if (done.text) say("");
  };
  /** Change many at once and say so, because some may be out of view or leave it. */
  const editMany = (targets: ReadonlySet<string>, change: Edit, did: string) => {
    edit(targets, change);
    say(`${count(targets.size)} ${did}.`);
    rescueFocus(
      () =>
        document.querySelector<HTMLElement>(".import-bar [aria-haspopup=dialog]") ??
        document.querySelector<HTMLElement>(".import-filter input:checked"),
    );
  };
  /** Under a filter the Note may go out of view, so go on with the one that takes its place. */
  const decide = (id: string, change: Edit, button: "in" | "out") => {
    const at = shown.findIndex(({ note }) => note.id === id);
    const next = shown[at + 1] ?? shown[at - 1];
    editOne(id, change);
    rescueFocus(
      () =>
        document.querySelector<HTMLElement>(`[data-note="${id}"] button`) ??
        document.querySelector<HTMLElement>(`[data-note="${next?.note.id}"] [data-decide="${button}"]`) ??
        document.querySelector<HTMLElement>(".import-filter input:checked"),
    );
  };
  /** Each paragraph becomes a Quote of its own. The first keeps the comment. */
  const divide = (id: string) => {
    const parts = notes.find((note) => note.id === id)!.text.split("\n");
    if (notes.length - 1 + parts.filter((text) => text.trim()).length > MOST_REVIEWED) {
      return setError(TOO_MANY);
    }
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
  const putAllBack = () => {
    const isOwn = !chosen.size && affected.some(({ out }) => out === "reader");
    const back = affected.filter((note) => !isComing(note) && (!isOwn || note.out === "reader"));
    editMany(new Set(back.map(({ id }) => id)), putBack, "put back");
  };
  const isUsed = (index: number) => coming.some(({ work }) => work === index);
  const many: MenuItem[] = [
    { label: "Keep", icon: "check", onSelect: () => editMany(ids, putIn, "kept") },
    { label: "Leave out", onSelect: () => editMany(ids, leaveOut, "left out") },
    ...(affected.some((note) => !isComing(note)) ? [{ label: "Put back", onSelect: putAllBack }] : []),
    { label: "Add or remove tags", divided: true, onSelect: () => setTagging(ids) },
    {
      label: "Make quotes",
      icon: "quote",
      onSelect: () => editMany(ids, () => ({ kind: "quote" }), "marked as quote"),
    },
    {
      label: "Make thoughts",
      onSelect: () => editMany(ids, () => ({ kind: "thought" }), "marked as thought"),
    },
    ...works.map(({ title }, index) => ({
      label: `From ${title}`,
      divided: index === 0,
      onSelect: () => editMany(ids, () => ({ work: index }), `set to ${title}`),
    })),
    { label: "Choose from your library", divided: !works.length, onSelect: () => setPicking(ids) },
    { label: "No source", onSelect: () => editMany(ids, () => ({ work: null }), "set to no source") },
    ...(affected.some(({ repaired }) => repaired !== null)
      ? [
          {
            label: "Use the suggested fixes",
            divided: true,
            onSelect: () => editMany(ids, () => ({ isRepaired: true }), "updated with the suggested fixes"),
          },
          {
            label: "Keep the original text",
            onSelect: () => editMany(ids, () => ({ isRepaired: false }), "set back to the original text"),
          },
        ]
      : []),
    ...(affected.some(({ suggested }) => suggested.length)
      ? [
          {
            label: "Remove suggested tags",
            divided: true,
            onSelect: () => editMany(ids, () => ({ suggested: [] }), "left without suggested tags"),
          },
        ]
      : []),
  ];
  const add = async (which: "in" | "all") => {
    if (!coming.length) return setError("You’ve left out every note. Put one back to continue.");
    const chosenOnes = which === "in" ? coming.filter(({ isIn }) => isIn) : coming;
    setBusy(which);
    setError(null);
    try {
      await onAdd({
        isLast: chosenOnes.length === coming.length,
        works: works.map(({ title, author, medium, kind, book, isFinished, url }) => ({
          title,
          author,
          medium,
          kind: kind ?? null,
          status: isFinished ? ("finished" as const) : ("unread" as const),
          url: url ?? null,
          bookId: book?.id ?? null,
        })),
        notes: chosenOnes.map((note) => ({
          id: note.id,
          kind: note.kind,
          text: wordsOf(note),
          comment: note.comment,
          speaker: note.speaker,
          work: note.work,
          chapter: note.chapter,
          page: note.page,
          written: note.written ?? null,
          tags: tagsOf(note),
        })),
      });
    } catch (reason) {
      setError(messageOf(reason));
    }
    setBusy(null);
  };
  const edited = notes.find(({ id }) => id === editing);
  return (
    <div className="stack">
      <div className="stack import-review" inert={isSent}>
        <div className="import-lead">
          <p className="quiet">
            {place && `${place}. `}
            {by
              ? `${by} sorted your notes. `
              : isSource
                ? "Your notes were split without AI. "
                : "Your notes were split at blank lines. "}
            {added > 0 && `${count(added)} added before. `}
            Fix anything that looks off, then choose Keep or Leave out.
          </p>
          <div className="row">
            <Button
              icon={isSource ? "back" : "clock"}
              iconOnly={isSource ? "Back to your sources" : "Finish later"}
              onClick={onLeave}
            />
            {onText && <Button icon="paste" iconOnly="Back to the text" onClick={() => setIsLeaving(true)} />}
          </div>
        </div>
        {works.some((_, index) => isUsed(index)) && (
          <section aria-labelledby="import-works">
            <h2 id="import-works" className="visually-hidden">
              Works
            </h2>
            <ul className="panel import-list import-works" role="list">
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
        <fieldset className="import-filter drawn-choice">
          <legend className="visually-hidden">Show</legend>
          <div className="card-choice">
            {SHOWN.map(({ value, label }) => (
              <label key={value} className="card-choice-option">
                <input
                  className="drawn-input"
                  type="radio"
                  name="import-show"
                  checked={show === value}
                  onChange={() => {
                    setShow(value);
                    clear();
                    say("");
                  }}
                />
                <span>
                  {label} <span className="quiet">({totals[value]})</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {shown.length === 0 && <p className="quiet">{SHOWN.find(({ value }) => value === show)!.empty}</p>}
        <ol className="panel import-list import-notes" role="list" aria-label="Your notes">
          {shown.map(({ note, number }) => (
            <NoteCard
              key={note.id}
              note={note}
              number={number}
              work={note.work === null ? null : works[note.work]!}
              isChosen={chosen.has(note.id)}
              onToggle={toggle}
              onEdit={setEditing}
              onChange={editOne}
              onDecide={decide}
              onDivide={divide}
            />
          ))}
        </ol>
      </div>
      <div className="import-bar row" role="group" aria-label="Import">
        {!isMoved && (
          <Button kind="primary" busy={busy !== null} onClick={() => void add(isPart ? "in" : "all")}>
            {busy === (isPart ? "in" : "all")
              ? "Adding…"
              : isSent
                ? "Try again"
                : isPart
                  ? `Add ${count(totals.in)}`
                  : `Add ${count(coming.length)}${hasNext ? " and continue" : ""}`}
          </Button>
        )}
        {!isSent && isPart && (
          <Button busy={busy !== null} onClick={() => void add("all")}>
            {busy === "all" ? "Adding…" : `Add all ${coming.length}`}
          </Button>
        )}
        {!isSent && ids.size > 0 && (
          <>
            <Button
              icon="tag"
              iconOnly={chosen.size ? `Tag ${chosen.size} selected` : `Tag all ${ids.size}`}
              aria-haspopup="dialog"
              onClick={() => setTagging(ids)}
            />
            <ChangeMenu
              total={chosen.size}
              all={show === "all" ? undefined : `Change all ${ids.size} shown`}
              items={many}
              onClear={clear}
            />
            {chosen.size < shown.length && (
              <Button
                icon="task"
                iconOnly="Select all"
                onClick={() => {
                  choose(shown.map(({ note }) => note.id));
                  rescueFocus(() =>
                    document.querySelector<HTMLElement>(".import-bar [aria-haspopup=dialog]"),
                  );
                }}
              />
            )}
          </>
        )}
        <span role="status" className="small quiet">
          <span key={done.turn}>{done.text}</span>
        </span>
        {state}
        {error && <Message tone="bad">{error}</Message>}
        {isSent && !isMoved && !busy && (
          <p className="small">We’re not sure these were added. Try again. Nothing will be added twice.</p>
        )}
      </div>
      <Dialog title="Edit this note" open={edited !== undefined} onClose={() => setEditing(null)}>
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
      <TagNotes
        notes={tagging && notes.filter(({ id }) => tagging.has(id))}
        onClose={() => setTagging(null)}
        onSave={(change) => {
          if (change.add.length || change.remove.size) {
            edit(tagging!, (note) => withChange(note, change));
            say(`Tags changed on ${count(tagging!.size)}.`);
          }
          setTagging(null);
        }}
      />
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
          say(`${count(targets.size)} set to ${book!.title}.`);
        }}
      />
      <Confirm
        title="Go back to the text?"
        open={isLeaving}
        action="Go back"
        cancel="Keep reviewing"
        onClose={() => setIsLeaving(false)}
        onConfirm={() => onText?.()}
      >
        <p>This deletes your review and any changes you made. You’ll get back the text you pasted.</p>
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
    <li>
      <span>
        <strong>{bookLabel(work.book ?? work)}</strong>
        <span className="small quiet">
          {" · "}
          {work.book
            ? kindName(work.book.medium, work.book.form ?? null)
            : kindName(work.medium, work.kind ?? null)}
          {" · "}
          {work.book ? "In your library" : "Will be added to your library"}
          {work.book && isNamedOtherwise(work, work.book) && ` · Your notes say ${bookLabel(work)}`}
        </span>
      </span>
      <Button
        icon="library"
        iconOnly={`Choose from your library: ${work.title}`}
        data-tip="Choose from your library"
        onClick={() => setOpen("pick")}
      />
      {!work.book && (
        <Button
          icon="edit"
          iconOnly={`Edit ${work.title}`}
          data-tip="Edit"
          onClick={() => {
            setDraft(work);
            setOpen("edit");
          }}
        />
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
        title="What is this from?"
        open={open === "pick"}
        single
        picked={work.book ? [work.book] : []}
        first={work.book ? "" : work.title}
        onClose={() => setOpen(null)}
        onPick={([book]) => onChange({ ...work, book: book! })}
      />
      <Dialog title="Edit source" open={open === "edit"} onClose={() => setOpen(null)}>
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
          <Field label="Author or creator">
            {(control) => (
              <input
                {...control}
                maxLength={300}
                value={draft.author}
                onChange={(event) => setDraft({ ...draft, author: event.target.value })}
              />
            )}
          </Field>
          <Field label="Type">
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
  onDecide: (id: string, change: Edit, button: "in" | "out") => void;
  onDivide: (id: string) => void;
}

function NoteCard(props: CardProps) {
  const { note, number, work, isChosen, onToggle, onEdit, onChange, onDecide, onDivide } = props;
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
    isIn = false,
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
    <li
      className="import-note"
      data-out={out ? "" : undefined}
      data-in={isIn ? "" : undefined}
      data-note={id}
    >
      <label className="import-pick">
        <Pick isChosen={isChosen} onToggle={(isRange) => onToggle(id, isRange)} />
        <span className="visually-hidden">
          Select note {number}: {[isQuote ? "Quote" : "Thought", ...from].join(" · ")}
        </span>
      </label>
      <div className="import-body">
        {repaired === null || isRepaired ? (
          <p className={isQuote ? "serif import-words" : "import-words"}>{savedText(note, wordsOf(note))}</p>
        ) : (
          <Repairs text={savedText(note, text)} repaired={savedText(note, repaired)} isQuote={isQuote} />
        )}
        {isQuote && comment && <p className="small quiet import-words">{comment}</p>}
        <div className="small quiet import-about">
          <span>
            <strong>{isQuote ? "Quote" : "Thought"}</strong>
            {from.length > 0 && ` · ${from.join(" · ")}`}
          </span>
          {tags.length + suggested.length > 0 && (
            <ul role="list" aria-label={`Tags of note ${number}`}>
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
                    aria-label={`Remove suggested tag ${tag} from note ${number}`}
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
          {out && <span>{OUT[out]}</span>}
          {!out && checks.length > 0 && <span className="import-check">{checks.join(" ")}</span>}
          {!out && repaired !== null && (
            <label className="row">
              <input
                type="checkbox"
                checked={isRepaired}
                onChange={(event) => {
                  const { checked } = event.target;
                  onChange(id, () => ({ isRepaired: checked }));
                }}
              />
              Use the suggested fixes<span className="visually-hidden"> in note {number}</span>
            </label>
          )}
        </div>
      </div>
      <div className="import-actions">
        {!out && isQuote && paragraphs.length > 1 && (
          <Button
            icon="split"
            iconOnly={`Split note ${number} into ${paragraphs.length} quotes`}
            data-tip={`Split into ${paragraphs.length} quotes`}
            onClick={() => onDivide(id)}
          />
        )}
        <Button icon="edit" iconOnly={`Edit note ${number}`} data-tip="Edit" onClick={() => onEdit(id)} />
        {!out && (
          <Button
            icon="check"
            iconOnly={`Keep note ${number}`}
            data-tip="Keep"
            aria-pressed={isIn}
            data-decide="in"
            onClick={() => onDecide(id, isIn ? () => ({ isIn: undefined }) : putIn, "in")}
          />
        )}
        <Button
          icon={out ? "restore" : "close"}
          iconOnly={`${out ? "Put back" : "Leave out"} note ${number}`}
          data-tip={out ? "Put back" : "Leave out"}
          data-decide="out"
          onClick={() => onDecide(id, out ? putBack : leaveOut, "out")}
        />
      </div>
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
  const about = value.work === null ? undefined : works[value.work];
  const place = wordsFor((about?.book ?? about)?.medium ?? "book");
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        const { kind, text, comment, speaker, chapter, page, work } = value;
        const tags = withTags(value.tags, tag);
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
      <Field label="Type">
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
          hint={isQuote ? undefined : "This will be added to the end of your thought."}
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
          <Field
            label={place.chapter.label}
            hint={isQuote ? undefined : "This will be added to the start of your thought."}
          >
            {(control) => (
              <input
                {...control}
                maxLength={200}
                value={value.chapter}
                onChange={(event) => set({ chapter: event.target.value })}
              />
            )}
          </Field>
          <Field label={place.page.label}>
            {(control) => (
              <input
                {...control}
                maxLength={200}
                value={value.page}
                onChange={(event) => set({ page: event.target.value })}
              />
            )}
          </Field>
          <Field label="Who said it" hint="If it isn’t the author.">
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
