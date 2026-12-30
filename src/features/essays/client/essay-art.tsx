"use client";

import Link from "next/link";
import { Fragment } from "react";
import { Globe, Portrait } from "@/features/worlds/client/art";
import type { EssayArt } from "@/features/worlds/shared/worlds";
import type { EssaySummary } from "../shared/essays";

/** A card shows one row of small pictures. The rest are counted, and the book's own page shows them all. */
const MAX_SHOWN = 6;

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
  const residents = books.flatMap(({ world }) => world?.previews ?? []).filter(({ id }) => id !== own?.id);
  // An essay that has met no creature shows only its books. An empty square there would look like a lost picture.
  if (!books.length && !own) return null;
  const pictures = [
    ...(own ? [<Portrait key={own.id} specimen={own} size="tiny" />] : []),
    ...books.map(({ id, world }) => (
      <Globe
        key={id}
        recipe={world?.recipe ?? null}
        isForming={world?.isForming}
        stage={world?.stage ?? 0}
        moons={world?.moons}
        influence={world?.influence}
        size="tiny"
      />
    )),
    ...residents.map((specimen) => <Portrait key={specimen.id} specimen={specimen} size="tiny" />),
  ];
  const hidden = Math.max(0, pictures.length - MAX_SHOWN) + more;
  return (
    <div className="essay-artwork">
      <div className="sky essay-sky" aria-hidden="true">
        {pictures.slice(0, MAX_SHOWN)}
        {hidden > 0 && <span className="essay-sky-more small">+{hidden} more</span>}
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
