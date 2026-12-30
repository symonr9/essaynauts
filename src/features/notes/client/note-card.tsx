"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { BookCover, type CoverSize } from "@/features/library/client/cover";
import { useSettings } from "@/features/settings/client/settings-context";
import { Icon, type IconName } from "@/ui/icon";
import { type CoveredWork, kindLabel, type NoteKind, type NoteSummary } from "../shared/notes";

/** "A. Vale, The Orchard Gate, p. 17", or whatever part of it is known. */
export function sourceLine(note: Pick<NoteSummary, "source" | "attribution" | "place">): string {
  const from = note.source
    ? [note.source.author, note.source.title].filter(Boolean).join(", ")
    : note.attribution;
  return [from, note.place].filter(Boolean).join(", ");
}

interface NoteCoverProps {
  kind: NoteKind;
  work: CoveredWork | null | undefined;
  size: CoverSize;
}

/** The cover of a Note's work, if it has one and the reader wants to see it. */
export function NoteCover({ kind, work, size }: NoteCoverProps) {
  const { settings } = useSettings();
  if (!work?.cover || !(kind === "quote" ? settings.quoteCovers : settings.noteCovers)) return null;
  return <BookCover id={work.id} cover={work.cover} crop={work.coverCrop} medium={work.medium} size={size} />;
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
  /** The cover of the work that `about` names. */
  cover?: Omit<NoteCoverProps, "size">;
  menu?: ReactNode;
}

/** Saved words on a card. A press anywhere on it opens them, apart from the menu. */
export function WordsCard(props: WordsCardProps) {
  const { label, icon, href, words, isQuoted, commentary, about, tags = [], cover, menu } = props;
  return (
    <article className="card words-card">
      <div className="card-head">
        <Link
          className="card-link words-kind small"
          href={href}
          aria-label={`Open ${label.toLowerCase()}: ${words.slice(0, 60)}`}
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
          {cover && <NoteCover {...cover} size="tiny" />}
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

/** What a card says about where a Note is from, and the work in the library that the line names. */
function origin(note: NoteSummary, from?: string): { line?: string; work: CoveredWork | null } {
  const isHere = note.source !== null && note.source.id === from;
  const source = isHere ? note.place : sourceLine(note);
  const here = note.books.find(({ id }) => id === from)?.part;
  if (source) return { line: here ? `${here} · ${source}` : source, work: isHere ? null : note.source };
  // One without a source says what it is about.
  const [first, ...others] = note.books.filter(({ id }) => id !== from);
  if (!first) return { line: here || undefined, work: null };
  const about = [first.title, first.part].filter(Boolean).join(", ");
  const line = `About ${about}${others.length ? ` and ${others.length} more` : ""}`;
  return { line: here ? `${here} · ${line}` : line, work: first };
}
export const aboutLine = (note: NoteSummary, from?: string) => origin(note, from).line;
export const workOf = (note: NoteSummary, from?: string) => origin(note, from).work;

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
      cover={{ kind: note.kind, work: workOf(note, from) }}
      tags={note.tags.map(({ name }) => name)}
      menu={menu}
    />
  );
}
