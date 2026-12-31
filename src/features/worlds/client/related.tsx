"use client";

import Link from "next/link";
import { useState } from "react";
import { Dialog } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import type { Growing, Related } from "../shared/planets";
import { TIER_LABEL } from "../shared/random";
import { shownName } from "../shared/worlds";
import { WONDER_LABEL } from "../shared/wonders";
import { PlanetArt, planetPath, Portrait, Sapling, WonderArt } from "./art";
import { useArt } from "./essay-worlds";
import { bookJournal } from "./journal-place";
import { PlaceButton } from "./place-button";

interface RelatedButtonProps {
  bookId: string;
  title: string;
  /** Changes when the work does, so what it led to is read again. */
  version: string;
}

/** What one work has led to. The button shows the plant that grows from its Notes. */
export function RelatedButton({ bookId, title, version }: RelatedButtonProps) {
  const { data } = useArt<Related>(`/books/${bookId}/related`, version);
  const [isOpen, setOpen] = useState(false);
  const growing = data?.growing;
  const label = `Related planets and Flora${growing ? `, ${growing.notes} of ${growing.goal} notes` : ""}`;
  return (
    <>
      <button
        type="button"
        className="button related-button"
        aria-label={label}
        data-tip="Related planets and Flora"
        onClick={() => setOpen(true)}
      >
        {growing ? (
          <>
            <Sapling growing={growing} size="tiny" />
            <span className="small" aria-hidden="true">
              {growing.notes} of {growing.goal} notes
            </span>
          </>
        ) : (
          <Icon name="worlds" />
        )}
      </button>
      <Dialog title="Related planets and Flora" open={isOpen} onClose={() => setOpen(false)}>
        {data ? (
          <Panel related={data} bookId={bookId} title={title} onLeave={() => setOpen(false)} />
        ) : (
          <p className="quiet" role="status">
            Looking for planets and Flora…
          </p>
        )}
      </Dialog>
    </>
  );
}

/** How far a plant has come, in pictures and words. */
export function GrowingPlant({ growing, isNamed }: { growing: Growing; isNamed?: boolean }) {
  const { work, inHidden, notes, goal, id } = growing;
  const left = goal - notes;
  const labelId = `growing-${id}`;
  return (
    <div className="growing">
      <span className="sky">
        <Sapling growing={growing} />
      </span>
      <div className="grow">
        <p id={labelId}>
          {isNamed && (
            <strong>
              {work ? (
                <Link href={`/library/${work.id}`}>{work.title}</Link>
              ) : inHidden ? (
                "A hidden work"
              ) : (
                "Notes about no work"
              )}{" "}
            </strong>
          )}
          <span className="small quiet">
            {left} more {left === 1 ? "note" : "notes"} until it’s grown
          </span>
        </p>
        <progress className="thin-progress" value={notes} max={goal} aria-labelledby={labelId} />
      </div>
    </div>
  );
}

interface PanelProps {
  related: Related;
  bookId: string;
  title: string;
  onLeave: () => void;
}

function Panel({ related, bookId, title, onLeave }: PanelProps) {
  const { planets, growing, flora, total, wonders, left } = related;
  const isEmpty = !planets.length && !growing && !flora.length && !wonders.length;
  return (
    <div className="stack related">
      {(planets.length > 0 || left !== null) && (
        <section className="stack-tight" aria-labelledby="related-planets">
          <h3 id="related-planets">Planets</h3>
          {planets.length > 0 ? (
            <ul className="related-list">
              {planets.map((planet) => (
                <li key={planet.id}>
                  <PlanetArt planet={planet} />
                  <span className="grow">
                    <Link href={planetPath(planet.id)} onClick={onLeave}>
                      {planet.name}
                    </Link>
                    <span className="small quiet">
                      {planet.residents
                        ? `${planet.residents} ${planet.residents === 1 ? "lives" : "live"} here`
                        : "Nobody lives here yet"}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="quiet">
              {left} more {left === 1 ? "work" : "works"} until your next planet. This one will help shape it.
            </p>
          )}
        </section>
      )}
      {growing && (
        <section className="stack-tight" aria-labelledby="related-growing">
          <h3 id="related-growing">Still growing</h3>
          <GrowingPlant growing={growing} />
        </section>
      )}
      {flora.length > 0 && (
        <section className="stack-tight" aria-labelledby="related-flora">
          <div className="row row-between">
            <h3 id="related-flora">Flora</h3>
            {total > flora.length && (
              <Link className="small" href={bookJournal(bookId, "flora")} onClick={onLeave}>
                See all {total}
              </Link>
            )}
          </div>
          <ul className="related-list">
            {flora.map((plant) => {
              const name = shownName(plant);
              return (
                <li key={plant.id}>
                  <span className="sky">
                    <Portrait specimen={plant} />
                  </span>
                  <span className="grow">
                    <Link href={`/journal/${plant.id}`} onClick={onLeave}>
                      {name}
                    </Link>
                    <span className="small quiet">
                      {plant.planet ? (
                        <>
                          Lives on{" "}
                          <Link href={planetPath(plant.planet.id)} onClick={onLeave}>
                            {plant.planet.name}
                          </Link>
                        </>
                      ) : (
                        `${TIER_LABEL[plant.tier]}, not placed yet`
                      )}
                    </span>
                  </span>
                  <PlaceButton find={plant} />
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {wonders.length > 0 && (
        <section className="stack-tight" aria-labelledby="related-wonders">
          <h3 id="related-wonders">Artifacts and events</h3>
          <ul className="related-list">
            {wonders.map((wonder) => (
              <li key={wonder.id}>
                <span className="sky">
                  <WonderArt recipe={wonder.recipe} />
                </span>
                <span className="grow">
                  {wonder.name}
                  <span className="small quiet">{WONDER_LABEL[wonder.kind]}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {isEmpty && (
        <p className="quiet">
          {left === null ? "Nothing yet. " : ""}Save a note about {title} to plant a seed.
        </p>
      )}
    </div>
  );
}
