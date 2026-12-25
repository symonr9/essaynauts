"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/ui/icon";
import { kindLabel, type NoteKind, type NoteSummary } from "../shared/notes";

/** "A. Vale, The Orchard Gate, p. 17", or whatever part of it is known. */
export function sourceLine(note: Pick<NoteSummary, "source" | "attribution" | "place">): string {
  const from = note.source
    ? [note.source.author, note.source.title].filter(Boolean).join(", ")
    : note.attribution;
  return [from, note.place].filter(Boolean).join(", ");
}

/** A card has room for a few tags. The Note's own page shows them all. */
const MAX_TAGS = 3;

interface WordsCardProps {
  /** What the words are, such as "Quote". */
  label: string;
  icon: IconName;
  href: string;
  words: string;
  /** The words are somebody else's. */
  isQuoted?: boolean;
  commentary?: string;
  /** Where they are from, or what they are about. */
  about?: string;
  tags?: string[];
  menu?: ReactNode;
}

/** Saved words on a card. A press anywhere on it opens them, apart from the menu. */
export function WordsCard(props: WordsCardProps) {
  const { label, icon, href, words, isQuoted, commentary, about, tags = [], menu } = props;
  return (
    <article className="card words-card">
      <div className="card-head">
        <Link
          className="card-link words-kind small"
          href={href}
          aria-label={`Open ${label}: ${words.slice(0, 60)}`}
        >
          <Icon name={icon} />
          {label}
        </Link>
        {menu}
      </div>
      {isQuoted ? (
        <blockquote className="serif prose clamp">{words}</blockquote>
      ) : (
        <p className="prose clamp">{words}</p>
      )}
      {commentary && <p className="small quiet prose clamp words-thoughts">{commentary}</p>}
      {(about || tags.length > 0) && (
        <footer className="card-foot small quiet">
          {about && <span className="card-about">{about}</span>}
          {tags.length > 0 && (
            <ul className="card-tags" role="list" aria-label="Tags">
              {tags.slice(0, MAX_TAGS).map((tag) => (
                <li key={tag}>{tag}</li>
              ))}
              {tags.length > MAX_TAGS && <li>+{tags.length - MAX_TAGS} more</li>}
            </ul>
          )}
        </footer>
      )}
    </article>
  );
}

const ICONS: Record<NoteKind, IconName> = {
  thought: "thought",
  quote: "quote",
  anecdote: "anecdote",
  link: "link",
};
/** Each kind with its icon, for the form that chooses one. */
export const iconOfKind = (kind: NoteKind) => ICONS[kind];

interface NoteCardProps {
  note: NoteSummary;
  /** The book page this card is on, so its own title is not repeated. */
  from?: string;
  menu?: ReactNode;
}

/** Where a Note is from. One without a source says what it is about. */
export function aboutLine(note: NoteSummary, from?: string): string | undefined {
  const source = note.source && note.source.id === from ? note.place : sourceLine(note);
  const [first, ...others] = note.books.filter(({ id }) => id !== from);
  return source || (first && `About ${first.title}${others.length ? ` and ${others.length} more` : ""}`);
}

export function NoteCard({ note, from, menu }: NoteCardProps) {
  return (
    <WordsCard
      label={kindLabel(note.kind)}
      icon={ICONS[note.kind]}
      href={`/notes/${note.id}`}
      words={note.kind === "link" ? (note.url ?? "") : note.text}
      isQuoted={note.kind === "quote"}
      commentary={note.commentary}
      about={aboutLine(note, from)}
      tags={note.tags.map(({ name }) => name)}
      menu={menu}
    />
  );
}
