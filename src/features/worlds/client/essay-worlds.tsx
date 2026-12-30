"use client";

import Link from "next/link";
import { type ComponentProps, useEffect, useState } from "react";
import { api } from "@/ui/api";
import { afterPress } from "@/ui/press";
import { TIER_LABEL } from "../shared/random";
import { type BookWorld, type EssayWorlds, shownName, type Specimen, type World } from "../shared/worlds";
import { Globe, Portrait, SpecimenLink, Unshaped, WonderArt, WorldLink } from "./art";
import { ChangeDesign } from "./change-design";
import { Forming, useDesignLine } from "./design-line";
import { freshJournal } from "./journal-place";
import { settleAll } from "./settling";

/**
 * Read art after discoveries have designs. A failure leaves the last art, or none, because nothing here may hold back
 * reading or writing. Change the version to look again.
 */
function useArt<T>(path: string, version: string): { data: T | null; busy: boolean } {
  // A design that arrives can change any of these pictures.
  const wanted = `${path} ${version} ${useDesignLine().version}`;
  const [{ data, seen }, setFound] = useState<{ data: T | null; seen: string }>({ data: null, seen: "" });
  useEffect(() => {
    const request = new AbortController();
    settleAll()
      .catch(() => {})
      .then(() => api<T>("GET", path, undefined, request.signal))
      .finally(afterPress)
      .then((next) => !request.signal.aborted && setFound({ data: next, seen: wanted }))
      .catch(() => !request.signal.aborted && setFound((last) => ({ ...last, seen: wanted })));
    return () => request.abort();
  }, [path, wanted]);
  return { data, busy: seen !== wanted };
}

export const useEssayWorlds = (essayId: string, version: string) =>
  useArt<EssayWorlds>(`/essays/${essayId}/worlds`, version);

/** A planet that was not designed yet when its page was read. */
export function LateGlobe({ bookId, size }: { bookId: string; size?: ComponentProps<typeof Globe>["size"] }) {
  const world = useArt<BookWorld>(`/worlds/${bookId}`, "").data?.world;
  return (
    <Globe
      recipe={world?.recipe ?? null}
      isForming={world?.isForming}
      stage={world?.stage ?? 0}
      moons={world?.moons}
      influence={world?.influence}
      size={size}
    />
  );
}

/** The world that belongs to one book, as a link. Nothing shows until the reader has revealed it. */
export function BookWorldLink({ bookId, version = "" }: { bookId: string; version?: string }) {
  const found = useArt<BookWorld>(`/worlds/${bookId}`, version).data;
  return found?.world ? <WorldLink world={found.world} label={`The world of ${found.world.title}`} /> : null;
}

interface BookWorldArtProps {
  bookId: string;
  version: string;
  /** The reader has revealed this world, so its place is kept while it loads. */
  expected: boolean;
}

/** A book's world and who lives there, in one row. Each leads to its own page. */
export function BookWorldArt({ bookId, version, expected }: BookWorldArtProps) {
  const { data, busy } = useArt<BookWorld>(`/worlds/${bookId}`, version);
  const world = data?.world;
  if (!world) {
    return expected && busy ? (
      <div className="sky row book-worldly" aria-hidden="true">
        <span className="art-link">
          <span className="sky">
            <Globe recipe={null} stage={0} />
          </span>
        </span>
      </div>
    ) : null;
  }
  return (
    <div className="sky row book-worldly" role="group" aria-label="This world">
      <WorldLink world={world} label={`The world of ${world.title}`} />
      {world.previews.map((specimen) => (
        <ResidentLink key={specimen.id} specimen={specimen} />
      ))}
    </div>
  );
}

/** A small picture of a resident that opens its entry. */
function ResidentLink({ specimen }: { specimen: Specimen }) {
  return (
    <Link
      className="art-link"
      href={`/journal/${specimen.id}`}
      aria-label={shownName(specimen)}
      title={shownName(specimen)}
    >
      <Portrait specimen={specimen} />
    </Link>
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
            <Link href={freshJournal("wonders")}>Field Journal</Link>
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

/** The creature of this essay: an empty place until it is unlocked, then itself. */
export function EssayCreature({ creature, unlocked, busy, announce }: EssayCreatureProps) {
  // Only a creature that was still missing here makes an entrance. Coming back to an essay never repeats it.
  const [hid, setHid] = useState(false);
  if (creature && (!creature.found || creature.found.isForming) && !hid) setHid(true);
  if (!creature) return null;
  const { found } = creature;
  const isReady = found !== null && !found.isForming;
  const size = announce ? "medium" : "small";
  return (
    <div className="essay-creature" data-creature tabIndex={-1} role={announce ? "status" : undefined}>
      <span className={isReady && hid && announce ? "sky settle" : "sky"} key={isReady ? "found" : "hidden"}>
        {found ? <Portrait specimen={found} size={size} /> : <Unshaped size={size} />}
      </span>
      {found?.isForming ? (
        <Forming kind="fauna" id={found.id} hasLink hasDesign={found.recipe?.drawn !== undefined} />
      ) : found ? (
        <div className="stack-tight found">
          <p>
            You found the <Link href={`/journal/${found.id}`}>{shownName(found)}</Link>.{" "}
            <span className="quiet">
              {TIER_LABEL[found.tier]} Fauna{found.book && `, living in ${found.book.title}`}
            </span>
          </p>
          <ChangeDesign specimen={found} canDesign={creature.canDesign} />
        </div>
      ) : !unlocked ? (
        <p className="quiet">No Fauna yet. Unlock it to see what this essay brings to life.</p>
      ) : (
        <p className="quiet">
          {busy
            ? "Your Fauna is on its way…"
            : "Your Fauna is here, but its picture isn’t ready yet. Reload the page to check again."}
        </p>
      )}
    </div>
  );
}
