"use client";

import Link from "next/link";
import { Fragment } from "react";
import { BookCover } from "@/features/library/client/cover";
import { Globe, Portrait, Unshaped } from "@/features/worlds/client/art";
import type { EssayArt } from "@/features/worlds/shared/worlds";
import type { EssaySummary } from "../shared/essays";

/** A card is small, so only a few residents fit. The book's own page shows them all. */
const MAX_RESIDENTS = 3;

/** Names what on these cards has no design yet, so the list can ask for it once. */
export const missingArt = (essays: EssaySummary[] = []): string =>
  essays
    .flatMap(({ art }) => [
      ...(art?.books.filter(({ world }) => !world?.recipe).map(({ id }) => id) ?? []),
      ...(art?.creature?.found && !art.creature.found.recipe ? [art.creature.found.id] : []),
    ])
    .join();

/** The books an essay is about, with their worlds and who lives there. The picture repeats nothing the card needs. */
export function EssayArtwork({ art: { books, more, creature } }: { art: EssayArt }) {
  const own = creature?.found;
  const residents = books
    .flatMap(({ world }) => world?.previews ?? [])
    .filter(({ id }) => id !== own?.id)
    .slice(0, MAX_RESIDENTS);
  if (!books.length && !creature) return null;
  return (
    <div className="essay-artwork">
      <div className="sky essay-sky" aria-hidden="true">
        {books.map(({ id, medium, cover, world }) => (
          <Fragment key={id}>
            {cover && <BookCover id={id} cover={cover} size="tiny" medium={medium} />}
            <Globe
              recipe={world?.recipe ?? null}
              stage={world?.stage ?? 0}
              moons={world?.moons}
              influence={world?.influence}
            />
          </Fragment>
        ))}
        {residents.map((specimen) => (
          <Portrait key={specimen.id} specimen={specimen} />
        ))}
        {own ? <Portrait specimen={own} /> : creature && <Unshaped />}
      </div>
      {books.length > 0 && (
        <p className="small quiet">
          About{" "}
          {books.map(({ id, title }, position) => (
            <Fragment key={id}>
              {position > 0 && (more ? ", " : " and ")}
              <Link href={`/library/${id}`}>{title}</Link>
            </Fragment>
          ))}
          {more > 0 && ` and ${more} more`}
        </p>
      )}
    </div>
  );
}
