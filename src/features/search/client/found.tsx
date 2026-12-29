"use client";

import Link from "next/link";
import { type ReactNode, useId, useState } from "react";
import type { Linked } from "@/features/answers/client/linked";
import { iconOfKind } from "@/features/notes/client/note-card";
import { KINDS } from "@/features/notes/shared/notes";
import { Button } from "@/ui/controls";
import { Icon, type IconName } from "@/ui/icon";
import { IconLink } from "@/ui/icon-link";
import {
  explain,
  type Found,
  grouped,
  hrefOf,
  type Reason,
  type SearchStatus,
  type SearchStyle,
} from "../shared/search";

const ICONS: Record<Found["root"]["kind"], IconName> = {
  note: "quote",
  essay: "essay",
  book: "library",
  reflection: "challenge",
};
/** The kinds of Note have the same icons as on their own cards. */
function iconOf({ root, label }: Found): IconName {
  const kind = root.kind === "note" && KINDS.find((one) => one.label === label);
  return kind ? iconOfKind(kind.value) : ICONS[root.kind];
}

/** The type first, in the words of the filter. A Quote found by the reader's thoughts on it is still a Quote. */
function typeOf({ root, label, isThought }: Found): string {
  const type = root.kind === "essay" && !/essay/i.test(label) ? `Essay, ${label.toLowerCase()}` : label;
  return isThought ? `${type}, your thoughts` : type;
}

/** One passage of the reader's library, with where it is from and why it is here. */
interface FoundCardProps {
  found: Found;
  number?: number;
  /** A summary being written rests on it. */
  isRead?: boolean;
  action?: ReactNode;
}

export function FoundCard({ found, number, isRead, action }: FoundCardProps) {
  const { root, label, text, source, isThought, quote, why, more } = found;
  const reason = useWhy(why);
  // An essay or a work found by its title would say it twice.
  const from = source === text ? null : source;
  const opens = root.kind === "reflection" ? "All reflections" : "Open";
  return (
    <article className="card found">
      <p className="found-head small">
        {number !== undefined && <span className="badge">{number}</span>}
        <span className="words-kind">
          <Icon name={iconOf(found)} />
          {typeOf(found)}
        </span>
        {isRead && <span className="badge">Being read</span>}
      </p>
      <div className="found-words">
        <p
          className={`prose clamp${!isThought && (label === "Quote" || label === "Highlight") ? " serif" : ""}`}
          dir="auto"
        >
          {text}
        </p>
        {quote && (
          <blockquote className="small serif clamp found-quote" dir="auto">
            {quote}
          </blockquote>
        )}
        {(from || more > 0) && (
          <p className="found-from small quiet">
            {from && <span dir="auto">{from}</span>}
            {more > 0 && (
              <span>
                {more} more {more === 1 ? "passage" : "passages"} there
              </span>
            )}
          </p>
        )}
      </div>
      <div className="card-tools">
        {action}
        <IconLink icon="external" label={`Open: ${text.slice(0, 60)}`} data-tip={opens} href={hrefOf(root)} />
        {reason.button}
      </div>
      {reason.text}
    </article>
  );
}

/** An icon that shows why a passage was found, and the words it shows. */
export function useWhy(reasons: Reason[]): { button: ReactNode; text: ReactNode } {
  const id = useId();
  const [isOpen, setOpen] = useState(false);
  const reason = explain(reasons);
  if (!reason) return { button: null, text: null };
  return {
    button: (
      <Button
        icon="info"
        iconOnly="Why this match?"
        aria-expanded={isOpen}
        aria-controls={isOpen ? id : undefined}
        onClick={() => setOpen(!isOpen)}
      />
    ),
    text: isOpen && (
      <p id={id} className="small quiet">
        {reason}
      </p>
    ),
  };
}

export function FoundList({ results, label }: { results: Found[]; label: string }) {
  return (
    <ul className="stack-tight" aria-label={label}>
      {results.map((found) => (
        <li key={found.id}>
          <FoundCard found={found} />
        </li>
      ))}
    </ul>
  );
}

/** Every passage of a search, by whose words they are. `children` draws the list item of one passage. */
export function FoundGroups({
  results,
  label = "Results",
  heading: Heading = "h2",
  children,
}: {
  results: Found[];
  label?: string;
  /** The heading each group has, where the list is part of a section. */
  heading?: "h2" | "h3";
  children: (found: Found) => ReactNode;
}) {
  return (
    <section className="stack" aria-label={label}>
      {grouped(results).map((group) => (
        <div key={group.value} className="stack-tight">
          <Heading className="found-group">{group.label}</Heading>
          <ul className="stack-tight" aria-label={group.label}>
            {group.results.map(children)}
          </ul>
        </div>
      ))}
    </section>
  );
}

/** A word that nothing holds is worth knowing, because the results rest on the other words. */
export function Unmatched({ words }: { words: string[] }) {
  if (!words.length) return null;
  const list = new Intl.ListFormat("en", { type: "disjunction" }).format(words.map((word) => `“${word}”`));
  return <p className="small quiet">Nothing you saved contains {list}.</p>;
}

interface NumberedProps {
  found: Found;
  number: number | undefined;
  linked: Linked;
  isRead?: boolean;
}

/** One passage in a list. With a number, a link in the summary can lead to it, and each points at the other. */
export function Numbered({ found, number, linked, isRead }: NumberedProps) {
  const isNumbered = number !== undefined;
  return (
    <li
      id={isNumbered ? `source-${number}` : undefined}
      tabIndex={isNumbered ? -1 : undefined}
      className="focus-target"
      data-lit={(isNumbered && linked.isSourceLit(number)) || undefined}
      {...(isNumbered && linked.forSource(number))}
    >
      <FoundCard found={found} number={number} isRead={isRead} />
    </li>
  );
}

/** Say when meaning was not compared, or not yet for everything, so an empty list is never misread. */
export function Reach({
  status,
  byMeaning,
  style,
}: {
  status: SearchStatus;
  byMeaning: boolean;
  style: SearchStyle;
}) {
  if (style === "exact") return null;
  if (status.model.state === "ready" && status.waiting > 0) {
    return (
      <p className="small quiet">
        Search by meaning is still getting ready. {status.waiting.toLocaleString()} of{" "}
        {status.passages.toLocaleString()} passages in your library can only be found by their words for now.
        Search again soon for more.
      </p>
    );
  }
  if (byMeaning) return null;
  return (
    <p className="small quiet">
      {status.model.state === "ready"
        ? "Only the words were compared this time."
        : "Only the words were compared. "}
      {status.model.state !== "ready" && (
        <Link href="/settings?search=meaning#answers">
          {status.model.state === "downloading"
            ? "The search model is downloading"
            : status.model.state === "unavailable"
              ? "Search by meaning does not work here"
              : "Turn on search by meaning"}
        </Link>
      )}
    </p>
  );
}
