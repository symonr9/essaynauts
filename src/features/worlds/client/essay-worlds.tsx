"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/ui/api";
import { describeOutline } from "../shared/fauna";
import { TIER_LABEL } from "../shared/random";
import { type BookWorld, type EssayWorlds, shownName, type Specimen, type World } from "../shared/worlds";
import { Globe, Portrait, Shadow, SpecimenLink, WonderArt, WorldLink } from "./art";
import { settleAll } from "./settling";

/**
 * Read art after discoveries have designs. A failure leaves the last art, or none, because nothing here may hold back
 * reading or writing. Change the version to look again.
 */
function useArt<T>(path: string, version: string): { data: T | null; busy: boolean } {
  const wanted = `${path} ${version}`;
  const [{ data, seen }, setFound] = useState<{ data: T | null; seen: string }>({ data: null, seen: "" });
  useEffect(() => {
    const request = new AbortController();
    settleAll()
      .catch(() => {})
      .then(() => api<T>("GET", path, undefined, request.signal))
      .then((next) => !request.signal.aborted && setFound({ data: next, seen: wanted }))
      .catch(() => !request.signal.aborted && setFound((last) => ({ ...last, seen: wanted })));
    return () => request.abort();
  }, [path, wanted]);
  return { data, busy: seen !== wanted };
}

export const useEssayWorlds = (essayId: string, version: string) =>
  useArt<EssayWorlds>(`/essays/${essayId}/worlds`, version);

/** A planet that was not designed yet when its page was read. */
export function LateGlobe({ bookId }: { bookId: string }) {
  const world = useArt<BookWorld>(`/worlds/${bookId}`, "").data?.world;
  return (
    <Globe
      recipe={world?.recipe ?? null}
      stage={world?.stage ?? 0}
      moons={world?.moons}
      influence={world?.influence}
    />
  );
}

/** The world that belongs to one book, as a link. Nothing shows until the reader has revealed it. */
export function BookWorldLink({ bookId, version = "" }: { bookId: string; version?: string }) {
  const found = useArt<BookWorld>(`/worlds/${bookId}`, version).data;
  return found?.world ? <WorldLink world={found.world} label={`The world of ${found.world.title}`} /> : null;
}

/** A book's world and who lives there, in one row. Each leads to its own page. */
export function BookWorldArt({ bookId, version }: { bookId: string; version: string }) {
  const world = useArt<BookWorld>(`/worlds/${bookId}`, version).data?.world;
  if (!world) return null;
  return (
    <div className="sky row book-worldly" role="group" aria-label="This world">
      <WorldLink world={world} label={`The world of ${world.title}`} />
      {world.previews.map((specimen) => (
        <Link
          key={specimen.id}
          className="art-link"
          href={`/journal/${specimen.id}`}
          aria-label={shownName(specimen)}
          title={shownName(specimen)}
        >
          <Portrait specimen={specimen} />
        </Link>
      ))}
    </div>
  );
}

/** One discovery as a link, once it has a design. */
export function FoundSpecimen({ id }: { id: string }) {
  const found = useArt<Specimen>(`/journal/${id}`, "").data;
  return found && <SpecimenLink specimen={found} />;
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

/** The celestial event found by completing this essay. */
export function EssayEvent({ event }: { event: EssayWorlds["event"] }) {
  // The region stays in the page, so the find is announced when it arrives.
  return (
    <div className={event ? "essay-creature" : undefined} role="status">
      {event && (
        <>
          <span className="sky">
            <WonderArt recipe={event.recipe} />
          </span>
          <p>
            You saw the {event.name}. <span className="quiet">Celestial event, in your </span>
            <Link href="/journal">Field Journal</Link>
          </p>
        </>
      )}
    </div>
  );
}

interface EssayCreatureProps {
  creature: EssayWorlds["creature"];
  unlocked: boolean;
  /** True while its design is on the way. */
  busy: boolean;
  /** Tell assistive technology about the change. Set this in one place per page. */
  announce?: boolean;
}

/** The creature of this essay: an outline while it hides, then itself. */
export function EssayCreature({ creature, unlocked, busy, announce }: EssayCreatureProps) {
  // Only a creature seen hiding here makes an entrance. Coming back to an essay never repeats it.
  const [hid, setHid] = useState(false);
  if (creature && !creature.found && !hid) setHid(true);
  if (!creature) return null;
  const { found, outline } = creature;
  const size = announce ? "medium" : "small";
  return (
    <div className="essay-creature" role={announce ? "status" : undefined}>
      <span className={found && hid && announce ? "sky settle" : "sky"} key={found ? "found" : "hidden"}>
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
          {!unlocked
            ? `Hiding nearby. ${describeOutline(outline)}`
            : busy
              ? "Your creature is coming out…"
              : "Your creature is out, but its picture is not ready yet. Reload to look again."}
        </p>
      )}
    </div>
  );
}
