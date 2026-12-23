"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { kindLabel, type NoteSummary } from "../shared/notes";

/** "A. Vale, The Orchard Gate, p. 17", or whatever part of it is known. */
export function sourceLine(note: Pick<NoteSummary, "source" | "attribution" | "place">): string {
  const from = note.source
    ? [note.source.author, note.source.title].filter(Boolean).join(", ")
    : note.attribution;
  return [from, note.place].filter(Boolean).join(", ");
}

interface NoteCardProps {
  note: NoteSummary;
  /** The book page this card is on, so its own title is not repeated. */
  from?: string;
  menu?: ReactNode;
}

export function NoteCard({ note, from, menu }: NoteCardProps) {
  const source = note.source?.id === from && from ? note.place : sourceLine(note);
  const heading = note.kind === "link" ? (note.url ?? "") : note.text;
  return (
    <article className="card note-card" data-kind={note.kind}>
      <div className="row small card-top">
        <span className="badge">{kindLabel(note.kind)}</span>
        {source && <span className="quiet">{source}</span>}
        {menu}
      </div>
      {note.kind === "quote" ? (
        <blockquote className="serif prose clamp">{heading}</blockquote>
      ) : (
        <p className="prose clamp">{heading}</p>
      )}
      {note.commentary && <p className="small prose clamp">{note.commentary}</p>}
      <p className="small">
        <Link href={`/notes/${note.id}`} aria-label={`Open ${kindLabel(note.kind)}: ${heading.slice(0, 60)}`}>
          Open
        </Link>
      </p>
    </article>
  );
}
