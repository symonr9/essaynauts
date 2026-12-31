"use client";

import Link from "next/link";
import { PlanetArt, planetPath, Portrait, Unshaped } from "@/features/worlds/client/art";
import { PlaceButton } from "@/features/worlds/client/place-button";
import { type EssayArt, shownName } from "@/features/worlds/shared/worlds";
import type { EssaySummary } from "../shared/essays";

/** Names what on these cards has no design yet, so the list can ask for it once. */
export const missingArt = (essays: EssaySummary[] = []): string =>
  essays
    .flatMap(({ id, unlocked, art }) =>
      unlocked && art?.creature && !art.creature.found?.recipe ? [id] : [],
    )
    .join();

/** The creature of an essay and its planet, as pictures and in words. */
export function EssayArtwork({
  art: { creature, planet },
  unlocked,
}: Pick<EssaySummary, "unlocked"> & { art: EssayArt }) {
  if (!creature) return null;
  const { found } = creature;
  return (
    <div className="essay-artwork">
      <div className="sky essay-sky" aria-hidden="true">
        {found ? <Portrait specimen={found} /> : <Unshaped />}
        {planet && <PlanetArt planet={planet} />}
      </div>
      <p className="small quiet">
        {!found ? (
          unlocked ? (
            "Fauna on its way"
          ) : (
            "Fauna not found yet"
          )
        ) : planet ? (
          <>
            {shownName(found)} lives on <Link href={planetPath(planet.id)}>{planet.name}</Link>
          </>
        ) : (
          `${shownName(found)} isn’t placed yet`
        )}
      </p>
      {found && !found.isForming && !planet && <PlaceButton find={found} />}
    </div>
  );
}
