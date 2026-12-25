"use client";

import { useId, useRef, useState } from "react";
import { TagMany } from "@/features/library/client/tag-many";
import { api, messageOf } from "@/ui/api";
import { Button, Message, Notice } from "@/ui/controls";
import { focusRow } from "@/ui/paged";
import { rescueFocus } from "@/ui/rescue-focus";
import { focusBar, PickItem, Selectable, useListSelection } from "@/ui/selection";
import type { NoteSummary } from "../shared/notes";
import { NoteCard } from "./note-card";
import { NoteMenu, noteTitle } from "./note-menu";

interface NoteListProps {
  notes: NoteSummary[];
  layout?: "grid" | "list-rows";
  /** The book page this list is on. */
  from?: string;
  reload: () => Promise<void>;
  /** A tag may be new. */
  onTags?: () => void;
  empty: string;
}

/** Notes that just went to Trash, and where the first of them was. */
interface Gone {
  ids: string[];
  position: number;
}

const count = (total: number) => `${total} ${total === 1 ? "Note" : "Notes"}`;

/** Notes as cards, with the same actions on every page that lists them. */
export function NoteList({ notes, layout = "grid", from, reload, onTags, empty }: NoteListProps) {
  const whole = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [gone, setGone] = useState<Gone | null>(null);
  const [busy, setBusy] = useState(false);
  const [tagging, setTagging] = useState<"add" | "remove" | null>(null);
  const selection = useListSelection(
    notes.map(({ id }) => id),
    () => setResult(null),
  );
  const { isSelecting } = selection;
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      await work();
    } catch (reason) {
      setResult({ tone: "bad", text: messageOf(reason) });
    } finally {
      setBusy(false);
    }
  };
  /** The card goes, and a way back takes its place. */
  const trash = (ids: string[]) =>
    run(async () => {
      await api("POST", "/notes/trash", { ids });
      const position = notes.findIndex(({ id }) => ids.includes(id));
      await reload();
      setGone({ ids, position });
      selection.clear();
      rescueFocus(() => whole.current?.querySelector<HTMLElement>("[data-undo]"));
    });
  const undo = ({ ids, position }: Gone) =>
    run(async () => {
      await api("POST", "/notes/restore", { ids });
      await reload();
      setGone(null);
      setResult({
        tone: "good",
        text: ids.length === 1 ? "The Note is back." : `${count(ids.length)} are back.`,
      });
      // Around the list, because an emptied one is only just coming back.
      focusRow(whole.current, position);
    });
  const cards = notes.map((note) => (
    <li key={note.id}>
      <NoteCard
        note={note}
        from={from}
        menu={
          isSelecting ? (
            <PickItem id={note.id} name={noteTitle(note)} selection={selection} />
          ) : (
            <NoteMenu note={note} onDone={setResult} onTrash={() => void trash([note.id])} />
          )
        }
      />
    </li>
  ));
  const back = gone && <Undo gone={gone} busy={busy} onUndo={() => void undo(gone)} />;
  if (back && !isSelecting) {
    cards.splice(
      gone.position,
      0,
      <li key="undo" className="card">
        {back}
      </li>,
    );
  }
  return (
    <div ref={whole} className="stack">
      <Notice>{!isSelecting && result?.tone === "good" && result.text}</Notice>
      {!isSelecting && result?.tone === "bad" && <Message tone="bad">{result.text}</Message>}
      <Selectable
        selection={selection}
        what="Notes"
        items={[
          { label: "Add a tag", icon: "plus", onSelect: () => setTagging("add") },
          { label: "Remove a tag", icon: "close", onSelect: () => setTagging("remove") },
          {
            label: "Move to Trash",
            icon: "trash",
            divided: true,
            onSelect: () => void trash(selection.chosen),
          },
        ]}
        result={
          <>
            {back}
            <span role="status">{result?.tone === "good" && result.text}</span>
            {result?.tone === "bad" && <Message tone="bad">{result.text}</Message>}
          </>
        }
      >
        {cards.length ? (
          <ul className={layout} aria-label="Notes">
            {cards}
          </ul>
        ) : (
          <p className="empty quiet">{empty}</p>
        )}
      </Selectable>
      <TagMany
        kind="notes"
        ids={selection.chosen}
        count={count}
        way={tagging}
        onClose={() => setTagging(null)}
        onDone={(text) => {
          setResult({ tone: "good", text });
          onTags?.();
          // What left a filtered list is not selected any more, and the button for it goes too.
          void reload().then(() => focusBar(whole.current));
        }}
      />
    </div>
  );
}

function Undo({ gone, busy, onUndo }: { gone: Gone; busy: boolean; onUndo: () => void }) {
  const said = useId();
  const total = gone.ids.length;
  return (
    <p className="row">
      <span id={said}>{total === 1 ? "The Note is in Trash." : `${count(total)} are in Trash.`}</span>
      <Button data-undo="" icon="restore" busy={busy} aria-describedby={said} onClick={onUndo}>
        Undo
      </Button>
    </p>
  );
}
