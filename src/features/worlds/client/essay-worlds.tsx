"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/ui/api";
import { describeOutline } from "../shared/fauna";
import { TIER_LABEL } from "../shared/random";
import { type BookWorld, type EssayWorlds, shownName, type World } from "../shared/worlds";
import { Portrait, Shadow, SpecimenLink, WorldLink } from "./art";
import { settleAll } from "./settling";

/**
 * Read art after discoveries have designs. A failure leaves the last art, or none, because nothing here may hold back
 * reading or writing. Change the version to look again.
 */
function useArt<T>(path: string, version: string): T | null {
  const [found, setFound] = useState<T | null>(null);
  useEffect(() => {
    const request = new AbortController();
    settleAll()
      .catch(() => {})
      .then(() => api<T>("GET", path, undefined, request.signal))
      .then((next) => !request.signal.aborted && setFound(next))
      .catch(() => {});
    return () => request.abort();
  }, [path, version]);
  return found;
}

export const useEssayWorlds = (essayId: string, version: string) =>
  useArt<EssayWorlds>(`/essays/${essayId}/worlds`, version);

/** The world that belongs to one book, as a link. Nothing shows until the reader has revealed it. */
export function BookWorldLink({ bookId, version = "" }: { bookId: string; version?: string }) {
  const found = useArt<BookWorld>(`/worlds/${bookId}`, version);
  return found?.world ? <WorldLink world={found.world} label={`The world of ${found.world.title}`} /> : null;
}

/** Who lives in the worlds of this essay, a few from each book. */
export function Residents({ worlds, except }: { worlds: World[]; except: string | undefined }) {
  const residents = worlds.flatMap((world) => world.previews).filter((item) => item.id !== except);
  if (!residents.length) return null;
  return (
    <details>
      <summary className="small">Who lives in these worlds</summary>
      <ul className="row">
        {residents.slice(0, 6).map((specimen) => (
          <li key={specimen.id}>
            <SpecimenLink specimen={specimen} />
          </li>
        ))}
      </ul>
    </details>
  );
}

interface EssayCreatureProps {
  creature: EssayWorlds["creature"];
  unlocked: boolean;
  /** Tell assistive technology about the change. Set this in one place per page. */
  announce?: boolean;
}

/** The creature of this essay: an outline while it hides, then itself. */
export function EssayCreature({ creature, unlocked, announce }: EssayCreatureProps) {
  if (!creature) return null;
  const { found, outline } = creature;
  const size = announce ? "medium" : "small";
  return (
    <div className="essay-creature" role={announce ? "status" : undefined}>
      <span className={found ? "sky settle" : "sky"} key={found ? "found" : "hidden"}>
        {found ? <Portrait specimen={found} size={size} /> : <Shadow outline={outline} size={size} />}
      </span>
      {found ? (
        <p>
          You found the <Link href={`/journal/${found.id}`}>{shownName(found)}</Link>.{" "}
          <span className="quiet">
            {TIER_LABEL[found.tier]} Fauna{found.book && `, living in ${found.book.title}`}
          </span>
        </p>
      ) : (
        <p className="quiet">
          {unlocked
            ? "Your creature is out, but its picture is not ready yet. Reload to look again."
            : `Hiding nearby. ${describeOutline(outline)}`}
        </p>
      )}
    </div>
  );
}
