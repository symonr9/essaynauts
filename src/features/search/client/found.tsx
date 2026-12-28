"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/ui/icon";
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

/** One passage of the reader's library, with where it is from and why it is here. */
export function FoundCard({ found, number, action }: { found: Found; number?: number; action?: ReactNode }) {
  const { root, label, text, source, isThought, quote, why, more } = found;
  return (
    <article className="card stack-tight found">
      <p className="row small">
        {number !== undefined && <span className="badge">{number}</span>}
        <span className="found-kind">
          <Icon name={ICONS[root.kind]} />
          {isThought ? "Your thoughts" : label}
        </span>
        {source && (
          <span className="quiet grow" dir="auto">
            {source}
          </span>
        )}
      </p>
      <p className={`prose clamp${label === "Quote" || label === "Highlight" ? " serif" : ""}`} dir="auto">
        {text}
      </p>
      {quote && (
        <blockquote className="small serif clamp found-quote" dir="auto">
          {quote}
        </blockquote>
      )}
      <div className="row small">
        {action}
        <Link href={hrefOf(root)} aria-label={`Open: ${text.slice(0, 60)}`}>
          {root.kind === "reflection" ? "All reflections" : "Open"}
        </Link>
        {more > 0 && (
          <span className="quiet">
            {more} more {more === 1 ? "passage" : "passages"} there
          </span>
        )}
        <Why reasons={why} />
      </div>
    </article>
  );
}

export function Why({ reasons }: { reasons: Reason[] }) {
  const reason = explain(reasons);
  if (!reason) return null;
  return (
    <details className="found-why small">
      <summary>Why this match?</summary>
      <p>{reason}</p>
    </details>
  );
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
  children,
}: {
  results: Found[];
  label?: string;
  children: (found: Found) => ReactNode;
}) {
  return (
    <section className="stack" aria-label={label}>
      {grouped(results).map((group) => (
        <div key={group.value} className="stack-tight">
          <h2 className="found-group">{group.label}</h2>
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

/** One passage in a list. With a number, a link in the summary can lead to it. */
export function Numbered({ found, number }: { found: Found; number: number | undefined }) {
  return (
    <li
      id={number === undefined ? undefined : `source-${number}`}
      tabIndex={number === undefined ? undefined : -1}
      className="focus-target"
    >
      <FoundCard found={found} number={number} />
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
