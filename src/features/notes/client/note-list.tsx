"use client";

import { useRef, useState } from "react";
import { Message, Notice } from "@/ui/controls";
import { focusRow } from "@/ui/paged";
import type { NoteSummary } from "../shared/notes";
import { NoteCard } from "./note-card";
import { NoteMenu } from "./note-menu";

interface NoteListProps {
  notes: NoteSummary[];
  layout?: "grid" | "list-rows";
  /** The book page this list is on. */
  from?: string;
  reload: () => Promise<void>;
  empty: string;
}

/** Notes as cards, with the same actions on every page that lists them. */
export function NoteList({ notes, layout = "grid", from, reload, empty }: NoteListProps) {
  const list = useRef<HTMLUListElement>(null);
  const [result, setResult] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  return (
    <>
      <Notice>{result?.tone === "good" && result.text}</Notice>
      {result?.tone === "bad" && <Message tone="bad">{result.text}</Message>}
      {notes.length === 0 && <p className="empty quiet">{empty}</p>}
      <ul ref={list} tabIndex={-1} className={`${layout} focus-target`} aria-label="Notes">
        {notes.map((note, position) => (
          <li key={note.id}>
            <NoteCard
              note={note}
              from={from}
              menu={
                <NoteMenu
                  note={note}
                  onDone={(next) => {
                    setResult(next);
                    if (next.text !== "The Note is in Trash.") return;
                    void reload().then(() => focusRow(list.current, position));
                  }}
                />
              }
            />
          </li>
        ))}
      </ul>
    </>
  );
}
