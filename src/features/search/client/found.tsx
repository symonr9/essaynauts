"use client";

import Link from "next/link";
import { Icon, type IconName } from "@/ui/icon";
import { explain, type Found, hrefOf } from "../shared/search";

const ICONS: Record<Found["root"]["kind"], IconName> = {
  note: "quote",
  essay: "essay",
  book: "book",
  reflection: "challenge",
};

/** One passage of the reader's library, with where it is from and why it is here. */
export function FoundCard({ found, number }: { found: Found; number?: number }) {
  const { root, label, text, source, isThought, quote, why, more } = found;
  const reason = explain(why);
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
        <Link href={hrefOf(root)} aria-label={`Open: ${text.slice(0, 60)}`}>
          {root.kind === "reflection" ? "All reflections" : "Open"}
        </Link>
        {more > 0 && (
          <span className="quiet">
            {more} more {more === 1 ? "passage" : "passages"} there
          </span>
        )}
        {reason && (
          <details className="found-why">
            <summary>Why this match?</summary>
            <p>{reason}</p>
          </details>
        )}
      </div>
    </article>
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
