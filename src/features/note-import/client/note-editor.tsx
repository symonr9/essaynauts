"use client";

import { useEffect, useRef, useState } from "react";
import { bookLabel, BookPicker, type PickedBook } from "@/features/library/client/book-picker";
import { cleanTag } from "@/features/library/shared/library";
import { wordsFor } from "@/features/library/shared/media";
import { KINDS, type NoteKind } from "@/features/notes/shared/notes";
import { api, messageOf } from "@/ui/api";
import { Button, Confirm, Field, Message } from "@/ui/controls";
import { Loaded } from "@/ui/loaded";
import { rescueFocus } from "@/ui/rescue-focus";
import { forgetDraft, useDraft } from "@/ui/use-draft";
import { useResource } from "@/ui/use-resource";
import type { Draft, RowDetail, WorkView } from "../shared/review";
import { workName } from "../shared/review";
import { type Actions, draftKey } from "./use-review";

interface EditorProps {
  actions: Actions;
  position: number;
  query: string;
  onMove: (position: number) => void;
  onClose: () => void;
}

/** One whole Note beside the lines it came from. */
export function NoteEditor(props: EditorProps) {
  const { actions, position, query } = props;
  const resource = useResource<RowDetail>(`/note-imports/${actions.review.id}/rows/${position}?${query}`);
  const { generation } = actions.review;
  const seen = useRef(generation);
  const { reload } = resource;
  useEffect(() => {
    if (generation !== seen.current) void reload();
    seen.current = generation;
  }, [generation, reload]);
  return (
    <>
      <Loaded resource={resource} what="the Note">
        {(row) => <Editor {...props} row={row} />}
      </Loaded>
      {resource.error && !resource.data && (
        <div>
          <Button
            onClick={() => {
              forgetDraft(draftKey(actions.review, position));
              props.onClose();
            }}
          >
            Back to the list
          </Button>
        </div>
      )}
    </>
  );
}

type Values = Omit<Draft, "tags" | "url" | "date"> & { tags: string; url: string; date: string };
const valuesOf = (draft: Draft): Values => ({
  ...draft,
  tags: draft.tags.join(", "),
  url: draft.url ?? "",
  date: draft.date ?? "",
});

const labelOf = ({ book, ref }: WorkView) => (book ? bookLabel(book) : workName(ref));

/** Works chosen in this tab. Text that is not saved can still name them after the page was left. */
const picked: WorkView[] = [];

function Editor({ actions, position, onMove, onClose, row }: EditorProps & { row: RowDetail }) {
  const { review, send, busy, error } = actions;
  const draft = useDraft<Values>(draftKey(review, position), valuesOf(row.draft));
  const { value } = draft;
  // Nothing typed during a save can be lost, because the form takes no changes until it ends.
  const set: typeof draft.set = (change) => !busy && draft.set(change);
  const works = new Map([...picked, ...row.works].map((work) => [work.id, work]));
  /** What to do once the reader agrees to lose what they typed. */
  const [losing, setLosing] = useState<{ next: () => void } | null>(null);
  const [picking, setPicking] = useState<"work" | "also" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const work = value.work ? works.get(value.work) : undefined;
  const words = wordsFor(work?.book?.medium ?? work?.ref.medium ?? "book");
  const isOut = row.status === "out" || row.status === "already";

  /** Store what was typed. Returns false when it could not be, so nothing moves on without it. */
  const save = async (): Promise<boolean> => {
    if (!draft.dirty) return true;
    if (!form.current!.reportValidity()) return false;
    const sent: Draft = {
      ...value,
      // A tag can hold a comma, so only a list that was typed here is split.
      tags:
        value.tags === row.draft.tags.join(", ")
          ? row.draft.tags
          : value.tags.split(",").map(cleanTag).filter(Boolean),
      url: value.url.trim() || null,
      date: value.date || null,
    };
    if (!(await send(`rows/${position}`, { draft: sent }, "Your changes are saved.", "PATCH"))) return false;
    draft.clear();
    return true;
  };
  const then = async (next: () => void) => {
    if (await save()) next();
  };
  const change = async (what: object, done: string) => {
    if (await send("change", { rows: [position], change: what }, done)) {
      draft.clear();
      onClose();
    }
  };
  const pick = async (books: PickedBook[]) => {
    setProblem(null);
    try {
      const found = await Promise.all(
        books.map(({ id }) => api<WorkView>("POST", `/note-imports/${review.id}/books/${id}`, {})),
      );
      picked.push(...found);
      const ids = found.map(({ id }) => id);
      set(
        picking === "work"
          ? { work: ids[0]! }
          : (now) => ({ also: [...new Set([...now.also, ...ids])].filter((id) => id !== now.work) }),
      );
    } catch (reason) {
      setProblem(messageOf(reason));
    }
  };
  const text = (name: "chapter" | "page" | "speaker", label: string, hint?: string) => (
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
  const ownWords = value.kind === "thought" || value.kind === "anecdote";
  return (
    <div className="import-editor">
      <form
        ref={form}
        className="panel stack"
        aria-label="Edit this Note"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void then(onClose);
        }}
      >
        <div className="row row-between">
          <h2 ref={heading} tabIndex={-1}>
            Edit this Note
          </h2>
          <div className="row">
            <Button
              kind="quiet"
              icon="back"
              aria-disabled={row.previous === null}
              onClick={() => void then(() => onMove(row.previous!))}
            >
              Previous
            </Button>
            <Button
              kind="quiet"
              icon="next"
              aria-disabled={row.following === null}
              onClick={() => void then(() => onMove(row.following!))}
            >
              Next
            </Button>
          </div>
        </div>
        {draft.restored && (
          <Message>This is what you typed earlier in this tab. It is not saved yet.</Message>
        )}
        {draft.outdated && (
          <Message tone="warn">
            Something you are changing here was also changed elsewhere. Saving replaces it with what you see.
          </Message>
        )}
        {row.reason && <Message tone="warn">{row.reason}</Message>}
        <Field label="Kind">
          {(control) => (
            <select
              {...control}
              value={value.kind}
              onChange={(event) => set({ kind: event.target.value as NoteKind })}
            >
              {KINDS.map((kind) => (
                <option key={kind.value} value={kind.value}>
                  {kind.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        {(value.kind === "link" || value.url) && (
          <Field
            label={value.kind === "link" ? "Address (required)" : "Address"}
            hint={value.kind === "link" ? undefined : "Only a Link has an address. It goes below the words."}
          >
            {(control) => (
              <input
                {...control}
                type="url"
                data-long=""
                required={value.kind === "link"}
                maxLength={2000}
                autoComplete="off"
                spellCheck={false}
                value={value.url}
                onChange={(event) => set({ url: event.target.value })}
              />
            )}
          </Field>
        )}
        <Field label={value.kind === "quote" ? "Exact words" : "Text"}>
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
        {(!ownWords || value.commentary) && (
          <Field
            label="Your thoughts about it"
            hint={ownWords ? "This kind of Note has one text, so it goes below the words above." : undefined}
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
        <fieldset className="stack-tight">
          <legend>
            <strong>Work</strong>
          </legend>
          <p>{work ? `${labelOf(work)}${work.answer === "none" ? " (no work)" : ""}` : "No work"}</p>
          <div className="row">
            <Button icon="library" onClick={() => setPicking("work")}>
              {work ? "Change work" : "Choose from your library"}
            </Button>
            {work && (
              <Button
                onClick={(event) => {
                  const buttons = event.currentTarget.parentElement;
                  set({ work: null });
                  rescueFocus(() => buttons?.querySelector("button"));
                }}
              >
                No work
              </Button>
            )}
          </div>
        </fieldset>
        <fieldset className="stack-tight">
          <legend>
            <strong>Also about</strong>
          </legend>
          {value.also.length > 0 && (
            <ul className="stack-tight">
              {value.also.map((id) => {
                const label = works.has(id) ? labelOf(works.get(id)!) : "A work";
                return (
                  <li key={id} className="row">
                    {label}
                    <Button
                      kind="quiet"
                      icon="close"
                      iconOnly={`Remove ${label}`}
                      onClick={(event) => {
                        const all = event.currentTarget.closest("fieldset");
                        set({ also: value.also.filter((other) => other !== id) });
                        rescueFocus(() => all?.querySelector("button"));
                      }}
                    />
                  </li>
                );
              })}
            </ul>
          )}
          <div>
            <Button icon="plus" onClick={() => setPicking("also")}>
              Add a work
            </Button>
          </div>
        </fieldset>
        <div className="grid">
          {text("chapter", words.chapter.label, words.chapter.hint)}
          {text("page", words.page.label, words.page.hint)}
          {(!ownWords || value.speaker) &&
            text(
              "speaker",
              value.kind === "link" ? "Author or site" : "Who said it",
              ownWords ? "Not kept with this kind of Note." : undefined,
            )}
          {(value.kind === "anecdote" || value.date) && (
            <Field
              label="When it happened"
              hint={value.kind === "anecdote" ? undefined : "Kept only with an Anecdote."}
            >
              {(control) => (
                <input
                  {...control}
                  type="date"
                  value={value.date}
                  onChange={(event) => set({ date: event.target.value })}
                />
              )}
            </Field>
          )}
        </div>
        <Field label="Tags" hint="Separate tags with commas.">
          {(control) => (
            <input
              {...control}
              autoComplete="off"
              value={value.tags}
              onChange={(event) => set({ tags: event.target.value })}
            />
          )}
        </Field>
        {(error ?? problem) && <Message tone="bad">{error ?? problem} What you typed is still here.</Message>}
        <div className="row">
          <Button type="submit" kind="primary" busy={busy}>
            Save
          </Button>
          <Button
            onClick={() => {
              const next = () => {
                draft.clear();
                onClose();
              };
              if (draft.dirty) setLosing({ next });
              else next();
            }}
          >
            Back to the list
          </Button>
          <Button
            icon={isOut ? "restore" : "never"}
            busy={busy}
            onClick={() =>
              void then(
                () =>
                  void change(
                    { set: "out", to: !isOut },
                    isOut ? "The Note is put back." : "The Note is left out.",
                  ),
              )
            }
          >
            {isOut ? "Put back" : "Leave out"}
          </Button>
          {row.edited && (
            <Button
              busy={busy}
              onClick={() => {
                const next = () => void change({ set: "reset" }, "The Note started over.");
                if (draft.dirty) setLosing({ next });
                else next();
              }}
            >
              Start over
            </Button>
          )}
          <span className="small quiet" role="status">
            {draft.dirty ? "Not saved yet" : ""}
          </span>
        </div>
      </form>
      <section className="stack-tight" aria-labelledby="import-original">
        <h2 id="import-original">In {row.file}</h2>
        <p className="small quiet">From line {row.line.toLocaleString("en")}. The file never changes.</p>
        <pre className="import-example" tabIndex={0} role="region" aria-label="What the file says" dir="auto">
          {row.original}
        </pre>
      </section>
      <Confirm
        title="Discard what you typed?"
        open={losing !== null}
        action="Discard"
        cancel="Keep editing"
        onClose={() => setLosing(null)}
        onConfirm={() => losing?.next()}
      >
        <p>Your last changes to this Note are not saved. This cannot be undone.</p>
      </Confirm>
      <BookPicker
        title={picking === "also" ? "What else is this Note about?" : "Which work is this Note from?"}
        open={picking !== null}
        single
        picked={[]}
        onClose={() => setPicking(null)}
        onPick={(books) => void pick(books)}
      />
    </div>
  );
}
