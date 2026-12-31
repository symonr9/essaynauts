"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { shownDay } from "@/features/library/shared/dates";
import { api } from "@/ui/api";
import { Button } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { ActionMenu } from "@/ui/menu";
import { rescueFocus, SLOW_LIST } from "@/ui/rescue-focus";
import { afterPress } from "@/ui/press";
import { TIER_LABEL } from "../shared/random";
import { type EssayWorlds, shownName, type Specimen } from "../shared/worlds";
import { PlanetArt, planetPath, Portrait, SpecimenLink, Unshaped, WonderArt } from "./art";
import { useChangeDesign } from "./change-design";
import { FavoriteButton } from "./favorite";
import { LogLine } from "./planet-log";
import { PlaceButton } from "./place-button";
import { moveNow, placeFinds } from "./placing";
import { Forming, useDesignLine } from "./design-line";
import { freshJournal } from "./journal-place";
import { settleAll } from "./settling";

/**
 * Read art after discoveries have designs. A failure leaves the last art, or none, because nothing here may hold back
 * reading or writing. Change the version to look again.
 */
export function useArt<T>(path: string, version: string): { data: T | null; busy: boolean } {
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

/** One discovery as a link, once it has a design. */
export function FoundSpecimen({ id }: { id: string }) {
  const found = useArt<Specimen>(`/journal/${id}`, "").data;
  return found && <SpecimenLink specimen={found} />;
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

interface EssayFaunaProps {
  worlds: EssayWorlds | null;
  unlocked: boolean;
  /** True while its design is on the way. */
  busy: boolean;
  words: number;
  minimum: number;
  children?: ReactNode;
}

/** The creature of this essay and where it lives. It has no shape until it is unlocked. */
export function EssayFauna({ worlds, unlocked, busy, words, minimum, children }: EssayFaunaProps) {
  const creature = worlds?.creature ?? null;
  const found = creature?.found ?? null;
  // Only a creature that was still missing here makes an entrance. Coming back to an essay never repeats it.
  const [hid, setHid] = useState(false);
  if (creature && (!found || found.isForming) && !hid) setHid(true);
  const box = useRef<HTMLDivElement>(null);
  const design = useChangeDesign(found, creature?.canDesign ?? false, box);
  const id = useId();
  const isReady = found !== null && !found.isForming;
  return (
    <section className="card stack-tight essay-fauna" aria-labelledby={id} data-creature tabIndex={-1}>
      <div className="row row-between" ref={box}>
        <h2 id={id}>Fauna</h2>
        {isReady && (
          <span className="row">
            {found.planet && <PlaceButton find={found} />}
            <FavoriteButton find={found} name={shownName(found)} />
            {design.items.length > 0 && <ActionMenu label="Change its design" items={design.items} />}
          </span>
        )}
      </div>
      <div className="essay-creature">
        <span className={isReady && hid ? "sky settle" : "sky"} key={isReady ? "found" : "hidden"}>
          {found ? (
            <Portrait specimen={found} size="medium" />
          ) : creature || !busy ? (
            <Unshaped size="medium" />
          ) : (
            // Keep its place, so its arrival never moves something the writer is about to press.
            <span className="art-sprite-medium" aria-hidden="true" />
          )}
        </span>
        {/* The words of the essay are counted beside the text, so nothing here speaks as they grow. */}
        {!found && !unlocked && (
          <p className="found">
            <span className="serif essay-fauna-name">Not found yet</span>
            <span className="small quiet" aria-hidden="true">
              {words < minimum ? `${words} of ${minimum} words` : "Ready to unlock"}
            </span>
          </p>
        )}
        <div className="essay-fauna-said" role="status">
          {found?.isForming ? (
            <Forming kind="fauna" id={found.id} hasLink hasDesign={found.recipe?.drawn !== undefined} />
          ) : found ? (
            <p className="found">
              <Link className="serif essay-fauna-name" href={`/journal/${found.id}`}>
                {shownName(found)}
              </Link>
              <span className="small quiet">
                {TIER_LABEL[found.tier]}
                {!found.planet && " · Not placed yet"}
              </span>
            </p>
          ) : (
            unlocked && (
              <p className="quiet">
                {busy
                  ? "Your Fauna is on its way…"
                  : "Your Fauna is here, but its picture isn’t ready yet. Reload the page to check again."}
              </p>
            )
          )}
        </div>
      </div>
      {!unlocked && words < minimum && (
        <progress
          className="thin-progress"
          aria-label="Words until you can unlock Fauna"
          value={words}
          max={minimum}
        />
      )}
      {children}
      {found && worlds && <FaunaHome find={found} worlds={worlds} />}
      {worlds?.lately && (
        <p className="small quiet">
          {shownDay(worlds.lately.at)}: <LogLine parts={worlds.lately.parts} />
        </p>
      )}
      {design.question}
    </section>
  );
}

interface FaunaHomeProps {
  find: Specimen;
  worlds: EssayWorlds;
}

/** Its planet, or a few that would suit it. */
function FaunaHome({ find, worlds: { planet, suggested, capacity } }: FaunaHomeProps) {
  const id = useId();
  if (planet) {
    return (
      <Link className="planet-row" href={planetPath(planet.id)}>
        <PlanetArt planet={planet} />
        <span className="grow">
          <strong>Lives on {planet.name}</strong>
          <span className="small quiet">
            {planet.residents} of {capacity} live there
          </span>
        </span>
        <Icon name="next" />
      </Link>
    );
  }
  return (
    <div className="stack-tight">
      {suggested.length > 0 && (
        <>
          <p id={id} className="small quiet">
            Planets that would suit it
          </p>
          <ul className="stack-tight" aria-labelledby={id}>
            {suggested.map((one) => (
              <li key={one.id}>
                <button
                  type="button"
                  className="planet-row"
                  aria-label={`Place on ${one.name}, ${one.residents} of ${capacity}`}
                  onClick={(event) => {
                    const around = event.currentTarget.closest<HTMLElement>("[data-creature]");
                    moveNow([find], one);
                    // The button goes once the planet is chosen.
                    rescueFocus(() => around, SLOW_LIST);
                  }}
                >
                  <PlanetArt planet={one} />
                  <span className="grow">
                    <strong>{one.name}</strong>
                    <span className="small quiet">
                      {one.residents} of {capacity}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <div>
        <Button icon={suggested.length ? "search" : "place"} onClick={() => placeFinds([find])}>
          {suggested.length ? "Choose another planet" : "Place on a planet"}
        </Button>
      </div>
    </div>
  );
}

interface EssayPillProps {
  worlds: EssayWorlds | null;
  isArtBusy: boolean;
  unlocked: boolean;
  onOpen: () => void;
}

/** The essay's Fauna and its planet in small, for the header. */
export function EssayPill({ worlds, isArtBusy, unlocked, onOpen }: EssayPillProps) {
  const creature = worlds?.creature;
  if (!creature && !(isArtBusy && !worlds)) return null;
  const { found = null } = creature ?? {};
  const planet = worlds?.planet;
  const fauna = found
    ? `Fauna: ${shownName(found)}${planet ? ` on ${planet.name}` : ""}`
    : unlocked
      ? "Fauna: on its way"
      : "Fauna: not found yet";
  // Say where it leads as well as what it shows.
  const label = `Open Properties. ${fauna}`;
  return (
    <button type="button" className="button essay-pill" aria-label={label} data-tip={label} onClick={onOpen}>
      {!creature ? (
        <span className="art-missing art-sprite-small" aria-hidden="true" />
      ) : found ? (
        <Portrait specimen={found} size="tiny" />
      ) : (
        <Unshaped />
      )}
      {planet && <PlanetArt planet={planet} />}
    </button>
  );
}
