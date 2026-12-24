"use client";

import { useState } from "react";
import { bookLabel, BookPicker, type PickedBook } from "@/features/library/client/book-picker";
import { cleanTag } from "@/features/library/shared/library";
import { KINDS, type NoteKind } from "@/features/notes/shared/notes";
import { ApiError } from "@/ui/api";
import { Button, Confirm, Dialog, Field } from "@/ui/controls";
import type { IconName } from "@/ui/icon";
import { ActionMenu, type MenuItem } from "@/ui/menu";
import { type Change, countNotes, type Filter } from "../shared/review";
import { CleanForm } from "./clean-dialog";
import type { Actions, Refusal } from "./use-review";

const KIND_ICON: Record<NoteKind, IconName> = {
  thought: "prompt",
  quote: "quote",
  anecdote: "clock",
  link: "link",
};
export const kindIcon = (kind: NoteKind) => KIND_ICON[kind];

const namesOf = (text: string) => text.split(",").map(cleanTag).filter(Boolean);

interface BulkBarProps {
  actions: Actions;
  filter: Filter;
  /** A search is on, and tags are part of what it looks through. */
  isSearched: boolean;
  total: number;
  selected: Set<number>;
  onAll: () => void;
  onClear: () => void;
  /** Before Notes are changed. "Left" means that they may no longer be in this list afterwards. */
  onChange: (left: boolean) => void;
  onFailed: () => void;
}

/** What can be done with the selected Notes. It never decides by itself what is imported. */
export function BulkBar({
  actions,
  filter,
  total,
  selected,
  onAll,
  onClear,
  onChange,
  onFailed,
  isSearched,
}: BulkBarProps) {
  const { send, busy } = actions;
  const [open, setOpen] = useState<"work" | "also" | "tags" | "place" | "clean" | "speaker" | null>(null);
  const [refused, setRefused] = useState<Refusal | null>(null);
  const count = selected.size;
  const isOut = filter === "out" || filter === "already";
  const change = async (next: Change, done: (count: string) => string, others?: number) => {
    const rows = [...selected];
    onChange(
      (filter === "choice" && next.set !== "tags" && next.set !== "clean") ||
        ["out", "comment", "join", "reset"].includes(next.set) ||
        (isSearched && (next.set === "tags" || next.set === "clean")),
    );
    try {
      const names = countNotes(others ?? rows.length);
      if (!(await send("change", { rows, change: next, skip: others !== undefined }, done(names))))
        onFailed();
    } catch (reason) {
      onFailed();
      const { message, details } = reason as ApiError;
      setRefused({
        message,
        others: details.others as number,
        examples: details.examples as Refusal["examples"],
        again: () => void change(next, done, details.others as number),
      });
    }
  };
  const attach = (set: "work" | "also", book: PickedBook) =>
    void change({ set, to: { book: book.id } }, (notes) =>
      set === "work"
        ? `${notes}: the work is ${bookLabel(book)}.`
        : `${notes}: also about ${bookLabel(book)}.`,
    );
  const kinds: MenuItem[] = KINDS.map(({ value, label }) => ({
    label,
    icon: KIND_ICON[value],
    onSelect: () => void change({ set: "kind", to: value }, (notes) => `${notes} changed to ${label}.`),
  }));
  const works: MenuItem[] = [
    { label: "Choose from your library…", icon: "library", onSelect: () => setOpen("work") },
    {
      label: "No work",
      icon: "close",
      onSelect: () => void change({ set: "work", to: null }, (notes) => `${notes}: no work.`),
    },
  ];
  const more: MenuItem[] = [
    { label: "Also about another work…", icon: "plus", onSelect: () => setOpen("also") },
    {
      label: "Join with the selected Notes next to it",
      icon: "plus",
      onSelect: () => void change({ set: "join" }, (notes) => `${notes} joined.`),
    },
    {
      label: "Make each paragraph a Quote",
      icon: "quote",
      onSelect: () =>
        void change({ set: "split", to: true }, (notes) => `${notes}: each paragraph becomes a Quote.`),
    },
    {
      label: "Keep the paragraphs together",
      icon: "quote",
      onSelect: () => void change({ set: "split", to: false }, (notes) => `${notes} kept as one Quote each.`),
    },
    { label: "Said by…", icon: "prompt", onSelect: () => setOpen("speaker") },
    { label: "Clean up scanned text…", icon: "adjust", onSelect: () => setOpen("clean") },
    {
      label: "Make it the comment of the Quote above",
      icon: "quote",
      onSelect: () =>
        void change({ set: "comment" }, (notes) => `${notes}: the text went to the Quotes above.`),
    },
    {
      label: "Start over with what the file says",
      icon: "restore",
      onSelect: () => void change({ set: "reset" }, (notes) => `${notes} started over.`),
    },
  ];
  const move: MenuItem = isOut
    ? {
        label: "Put back",
        icon: "restore",
        onSelect: () => void change({ set: "out", to: false }, (notes) => `${notes} put back.`),
      }
    : {
        label: "Leave out",
        icon: "never",
        onSelect: () => void change({ set: "out", to: true }, (notes) => `${notes} left out.`),
      };
  const tags: MenuItem = { label: "Tags…", icon: "subject", onSelect: () => setOpen("tags") };
  const place: MenuItem = { label: "Place…", icon: "added", onSelect: () => setOpen("place") };
  return (
    <>
      <div
        className="import-bulk"
        role="group"
        aria-label="Change the selected Notes"
        data-on={count > 0 || undefined}
      >
        <strong role="status">
          {count ? `${count.toLocaleString("en")} selected` : <span className="quiet">None selected</span>}
        </strong>
        {count > 0 && (
          <>
            <div className="import-bulk-wide">
              <ActionMenu label="Work" text="Work" icon="library" items={works} />
              <ActionMenu label="Kind" text="Kind" icon="prompt" items={kinds} />
              <Button kind="quiet" icon="subject" busy={busy} onClick={tags.onSelect}>
                Tags
              </Button>
              <Button kind="quiet" icon="book" busy={busy} onClick={place.onSelect}>
                Place
              </Button>
              <Button kind="quiet" icon={move.icon} busy={busy} onClick={move.onSelect}>
                {move.label}
              </Button>
              <ActionMenu label="More" text="More" items={more} />
            </div>
            <div className="import-bulk-narrow">
              <ActionMenu
                label="Change selected"
                text="Change selected"
                icon="adjust"
                items={[
                  move,
                  { ...works[0]!, label: "Work from your library…", divided: true },
                  works[1]!,
                  ...kinds.map((item, index) => ({
                    ...item,
                    label: `Kind: ${item.label}`,
                    divided: index === 0,
                  })),
                  { ...tags, divided: true },
                  place,
                  ...more,
                ]}
              />
            </div>
          </>
        )}
        <span className="import-bulk-end">
          {count < total && (
            <Button kind="quiet" onClick={onAll}>
              Select all {total.toLocaleString("en")}
            </Button>
          )}
          {count > 0 && (
            <Button kind="quiet" onClick={onClear}>
              Clear
            </Button>
          )}
        </span>
      </div>
      <BookPicker
        title={open === "also" ? "What else are these Notes about?" : "Which work are these Notes from?"}
        open={open === "work" || open === "also"}
        single
        picked={[]}
        onClose={() => setOpen(null)}
        onPick={([book]) => attach(open as "work" | "also", book!)}
      />
      <Dialog title={`Tags for ${countNotes(count)}`} open={open === "tags"} onClose={() => setOpen(null)}>
        <TagForm
          onClose={() => setOpen(null)}
          onSave={(add, remove) =>
            void change({ set: "tags", add, remove }, (notes) => `The tags of ${notes} changed.`)
          }
        />
      </Dialog>
      <Dialog title={`Place for ${countNotes(count)}`} open={open === "place"} onClose={() => setOpen(null)}>
        <PlaceForm
          onClose={() => setOpen(null)}
          onSave={(next) =>
            void change({ set: "place", ...next }, (notes) => `The place of ${notes} changed.`)
          }
        />
      </Dialog>
      <Dialog
        title={`Who said ${countNotes(count)}?`}
        open={open === "speaker"}
        onClose={() => setOpen(null)}
      >
        <SpeakerForm
          onClose={() => setOpen(null)}
          onSave={(to) =>
            void change({ set: "speaker", to }, (notes) =>
              to ? `${notes}: said by ${to}.` : `${notes}: the words are the author’s.`,
            )
          }
        />
      </Dialog>
      <Dialog title="Clean up scanned text" open={open === "clean"} onClose={() => setOpen(null)}>
        {open === "clean" && (
          <CleanForm
            review={actions.review}
            rows={[...selected]}
            onClose={() => setOpen(null)}
            onClean={(rules, only) =>
              void change({ set: "clean", rules, only }, (notes) => `The text of ${notes} was cleaned up.`)
            }
          />
        )}
      </Dialog>
      <Confirm
        title="Some Notes cannot take this change"
        open={refused !== null}
        action={refused?.others ? `Change the other ${refused.others.toLocaleString("en")}` : "OK"}
        tone="primary"
        onClose={() => setRefused(null)}
        onConfirm={() => refused?.others && refused.again()}
      >
        <p>{refused?.message}</p>
        <ul className="stack-tight">
          {refused?.examples.map(({ position, title, reason }) => (
            <li key={position}>
              “{title}” <span className="quiet">{reason}</span>
            </li>
          ))}
        </ul>
      </Confirm>
    </>
  );
}

function TagForm({
  onSave,
  onClose,
}: {
  onSave: (add: string[], remove: string[]) => void;
  onClose: () => void;
}) {
  const [add, setAdd] = useState("");
  const [remove, setRemove] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        const lists = [namesOf(add), namesOf(remove)] as const;
        if (!lists[0].length && !lists[1].length) return setError("Type a tag to add or remove.");
        onSave(...lists);
        onClose();
      }}
    >
      <Field label="Add" hint="Separate tags with commas." error={error}>
        {(control) => (
          <input
            {...control}
            maxLength={600}
            autoComplete="off"
            value={add}
            onChange={(event) => setAdd(event.target.value)}
          />
        )}
      </Field>
      <Field label="Remove" hint="Other tags stay.">
        {(control) => (
          <input
            {...control}
            maxLength={600}
            autoComplete="off"
            value={remove}
            onChange={(event) => setRemove(event.target.value)}
          />
        )}
      </Field>
      <div className="row">
        <Button type="submit" kind="primary">
          Change tags
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}

function SpeakerForm({ onSave, onClose }: { onSave: (to: string) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(name.trim());
        onClose();
      }}
    >
      <Field label="Name" hint="Leave it empty when the words are the author’s.">
        {(control) => (
          <input
            {...control}
            maxLength={200}
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>
      <div className="row">
        <Button type="submit" kind="primary">
          Change speaker
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}

interface PlaceFormProps {
  onSave: (place: { chapter?: string; page?: string }) => void;
  onClose: () => void;
}

function PlaceForm({ onSave, onClose }: PlaceFormProps) {
  const [chapter, setChapter] = useState("");
  const [page, setPage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = (place: { chapter?: string; page?: string }) => {
    onSave(place);
    onClose();
  };
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (!chapter.trim() && !page.trim()) return setError("Type a chapter or a page.");
        save({ ...(chapter.trim() && { chapter }), ...(page.trim() && { page }) });
      }}
    >
      <Field label="Chapter" hint="Leave a field empty to keep what each Note has." error={error}>
        {(control) => (
          <input
            {...control}
            maxLength={200}
            autoComplete="off"
            value={chapter}
            onChange={(event) => setChapter(event.target.value)}
          />
        )}
      </Field>
      <Field label="Page">
        {(control) => (
          <input
            {...control}
            maxLength={200}
            autoComplete="off"
            value={page}
            onChange={(event) => setPage(event.target.value)}
          />
        )}
      </Field>
      <div className="row">
        <Button type="submit" kind="primary">
          Change place
        </Button>
        <Button onClick={() => save({ chapter: "", page: "" })}>Clear both</Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}
