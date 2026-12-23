"use client";

import { useEffect, useRef, useState } from "react";
import { bookLabel, BookPicker } from "@/features/library/client/book-picker";
import { type Medium, MEDIUM_OPTIONS, wordsFor } from "@/features/library/shared/media";
import { Button, Dialog, Field } from "@/ui/controls";
import { Loaded } from "@/ui/loaded";
import { ActionMenu, type MenuItem } from "@/ui/menu";
import { rescueFocus } from "@/ui/rescue-focus";
import { useResource } from "@/ui/use-resource";
import { countNotes, type WorkView, workName } from "../shared/review";
import type { Actions } from "./use-review";

const nameOf = ({ ref }: WorkView) => workName(ref);
const kindOf = (medium: Medium | null) => (medium && medium !== "book" ? ` · ${wordsFor(medium).label}` : "");

/** The works that the files name: what is still open, then what was matched. */
export function Questions({ actions }: { actions: Actions }) {
  const { review, send, busy } = actions;
  const resource = useResource<{ works: WorkView[]; more: number }>(`/note-imports/${review.id}/works`);
  const heading = useRef<HTMLHeadingElement>(null);
  const [picking, setPicking] = useState<WorkView | null>(null);
  const [adding, setAdding] = useState<WorkView | null>(null);
  const { reload } = resource;
  const first = useRef(review.generation);
  useEffect(() => {
    if (review.generation !== first.current) void reload();
    first.current = review.generation;
  }, [review.generation, reload]);
  const answer = async (works: WorkView[], to: object, done: string) => {
    if (await send("works", { answers: works.map(({ id }) => ({ work: id, ...to })) }, done)) {
      rescueFocus(() => heading.current, 60);
    }
  };
  return (
    <Loaded resource={resource} what="the works">
      {({ works, more }) => {
        const open = works.filter((work) => !work.answer && !work.book);
        const settled = works.filter((work) => work.answer || work.book);
        const fresh = open.filter((work) => !work.candidates.length && work.guess.title);
        const row = (work: WorkView) => (
          <WorkRow
            key={work.id}
            work={work}
            onPick={() => setPicking(work)}
            onAdd={() => setAdding(work)}
            onAnswer={(to, done) => void answer([work], to, done)}
          />
        );
        if (!works.length) return null;
        return (
          <section className="panel stack" aria-labelledby="import-works">
            <h2 id="import-works" ref={heading} tabIndex={-1}>
              {open.length
                ? `${open.length}${more ? "+" : ""} ${open.length === 1 ? "work" : "works"} to match`
                : "Every work is matched"}
            </h2>
            {open.length > 0 && <ul className="import-works">{open.map(row)}</ul>}
            {fresh.length > 1 && (
              <div>
                <Button
                  icon="plus"
                  busy={busy}
                  onClick={() =>
                    void answer(fresh, { to: "new" }, `${fresh.length} works will be added to your library.`)
                  }
                >
                  Add the {fresh.length} that are not in your library
                </Button>
              </div>
            )}
            {settled.length > 0 && (
              <details className="import-settled">
                <summary>
                  {settled.length} matched
                  {settled.some((work) => work.match === "title" && !work.answer) && ", some by title only"}
                </summary>
                <ul className="import-works">{settled.map(row)}</ul>
              </details>
            )}
            <BookPicker
              title={picking ? `Which work is “${nameOf(picking)}”?` : ""}
              open={picking !== null}
              single
              picked={picking?.book ? [picking.book] : []}
              onClose={() => setPicking(null)}
              onPick={([book]) =>
                void answer(
                  [picking!],
                  { to: "library", book: book!.id },
                  `Matched with ${bookLabel(book!)}.`,
                )
              }
            />
            <Dialog title="Add to your library" open={adding !== null} onClose={() => setAdding(null)}>
              {adding && (
                <NewWork
                  work={adding}
                  onClose={() => setAdding(null)}
                  onAdd={(to) =>
                    void answer([adding], { to: "new", ...to }, `${to.title} will be added to your library.`)
                  }
                />
              )}
            </Dialog>
          </section>
        );
      }}
    </Loaded>
  );
}

interface WorkRowProps {
  work: WorkView;
  onPick: () => void;
  onAdd: () => void;
  onAnswer: (to: object, done: string) => void;
}

function WorkRow({ work, onPick, onAdd, onAnswer }: WorkRowProps) {
  const { answer, book, candidates, match, notes } = work;
  const name = nameOf(work);
  const current = book
    ? bookLabel(book)
    : answer === "new"
      ? "Add to library"
      : answer === "none"
        ? "No work"
        : "Choose";
  const items: MenuItem[] = [
    ...candidates.map((candidate): MenuItem => ({
      label: `${bookLabel(candidate)}${kindOf(candidate.medium)}`,
      checked: candidate.id === book?.id,
      onSelect: () =>
        onAnswer({ to: "library", book: candidate.id }, `Matched with ${bookLabel(candidate)}.`),
    })),
    {
      label: "Choose from your library…",
      icon: "library",
      divided: candidates.length > 0,
      onSelect: onPick,
    },
    { label: "Add to your library…", icon: "plus", onSelect: onAdd },
    {
      label: "No work",
      icon: "close",
      onSelect: () => onAnswer({ to: "none" }, `Notes about “${name}” will have no work.`),
    },
  ];
  const hint = book
    ? [match === "title" && !answer && "Same title. The file names no author.", book.hidden && "Hidden work"]
        .filter(Boolean)
        .join(" ")
    : answer
      ? ""
      : candidates.length
        ? "Close match"
        : "Not in your library";
  return (
    <li>
      <span className="import-work-name">
        <strong>“{name}”</strong>
        <span className="quiet">{kindOf(work.ref.medium)}</span>
      </span>
      <span className="quiet">{countNotes(notes)}</span>
      <ActionMenu
        className="import-choice"
        choice
        label={`Work for “${name}”`}
        text={current}
        items={items}
      />
      <span className="small quiet">{hint}</span>
    </li>
  );
}

interface NewWorkProps {
  work: WorkView;
  onClose: () => void;
  onAdd: (to: { title: string; author: string; medium: Medium }) => void;
}

function NewWork({ work, onClose, onAdd }: NewWorkProps) {
  const [title, setTitle] = useState(work.guess.title);
  const [author, setAuthor] = useState(work.guess.author);
  const [medium, setMedium] = useState<Medium>(work.ref.medium ?? "book");
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        onAdd({ title, author, medium });
        onClose();
      }}
    >
      <Field label="Title (required)">
        {(control) => (
          <input
            {...control}
            required
            maxLength={500}
            autoComplete="off"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        )}
      </Field>
      <Field label="Who made it">
        {(control) => (
          <input
            {...control}
            maxLength={300}
            autoComplete="off"
            value={author}
            onChange={(event) => setAuthor(event.target.value)}
          />
        )}
      </Field>
      <Field label="Kind">
        {(control) => (
          <select {...control} value={medium} onChange={(event) => setMedium(event.target.value as Medium)}>
            {MEDIUM_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <p className="small quiet">It is added when you import the Notes, as not started.</p>
      <div className="row">
        <Button type="submit" kind="primary">
          Add
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}
