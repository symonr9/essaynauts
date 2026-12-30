"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { api, messageOf } from "@/ui/api";
import { Button, Field, Message, Notice } from "@/ui/controls";
import { Loaded } from "@/ui/loaded";
import { Paged } from "@/ui/paged";
import { rescueFocus } from "@/ui/rescue-focus";
import { useResource } from "@/ui/use-resource";
import { MOTIF_KEYS, type MotifKey, motifOf } from "../shared/motifs";
import { describePlanet, landmarkOf, MOON_PAGES, type PlanetRecipe, weatherOf } from "../shared/planet";
import { TIER_LABEL } from "../shared/random";
import type { BookWorld, JournalPage, Slot, System, World } from "../shared/worlds";
import { Globe, Scene, worldPath } from "./art";
import { Forming } from "./design-line";
import { SpecimenList } from "./journal-page";
import { Redesign } from "./redesign";
import { Settling } from "./settling";

interface BookWorldProps {
  bookId: string;
  /** The reader added something, so other pictures of this world are out of date. */
  onChange: () => void;
}

/** A book's planet, its system and who lives there. */
export function BookWorldView(props: BookWorldProps) {
  return (
    <Settling>
      <Place {...props} />
    </Settling>
  );
}

function Place({ bookId, onChange }: BookWorldProps) {
  const found = useResource<BookWorld>(`/worlds/${bookId}`);
  return (
    <Loaded resource={found} what="this world">
      {({ world, waiting, isDynamic }) => (
        <>
          {waiting > 0 && (
            <Message>
              <p>{world ? "There’s something new to see here." : "You haven’t seen this world yet."}</p>
              <div>
                <Link className="button" href="/library/discoveries">
                  Open your discoveries
                </Link>
              </div>
            </Message>
          )}
          {world && (
            <Landscape
              world={world}
              isDynamic={isDynamic}
              onChange={(next) => {
                found.set(next);
                onChange();
              }}
            />
          )}
        </>
      )}
    </Loaded>
  );
}

const STAGES = ["Added to your library", "Started", "Finished"];

interface LandscapeProps {
  world: World;
  isDynamic: boolean;
  onChange: (next: BookWorld) => void;
}

function Landscape({ world, isDynamic, onChange }: LandscapeProps) {
  const { recipe, isForming, stage, influence, moons, previews, bookId, title, medium } = world;
  const text = recipe && describePlanet(recipe, stage, influence);
  const view = useRef<HTMLElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  /** How the world looked before the last change, for as long as this page is open. */
  const [before, setBefore] = useState<PlanetRecipe | null>(null);
  /** The look a new design was asked for in place of. Undo reaches it once that design is here. */
  const [asked, setAsked] = useState<PlanetRecipe | null>(null);
  if (asked && recipe && !isForming) {
    setAsked(null);
    if (recipe.drawn?.name !== asked.drawn?.name) setBefore(asked);
  }
  const undo = async () => {
    setProblem(null);
    try {
      onChange(await api<BookWorld>("PUT", `/worlds/${bookId}`, { recipe: before }));
      setBefore(null);
      setNotice("Back to the previous look.");
    } catch (error) {
      setNotice(null);
      setProblem(messageOf(error));
    }
    rescueFocus(() => view.current);
  };
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <>
      <section ref={view} tabIndex={-1} className="panel world-view" data-creature aria-label="This world">
        <div className="sky">
          <Globe
            recipe={recipe}
            isForming={isForming}
            stage={stage}
            moons={moons}
            influence={influence}
            size="medium"
            label={isForming ? `The silhouette of the world of ${title}` : `The world of ${title}`}
          />
        </div>
        <div className="stack">
          {recipe && isForming ? (
            <Forming kind="planet" from={bookId} hasDesign={recipe.drawn !== undefined} />
          ) : recipe && text ? (
            <>
              {recipe.drawn && <h2>{recipe.drawn.name}</h2>}
              <p className="row">
                <span className="badge">{TIER_LABEL[recipe.tier]}</span>
                <span className="quiet">{weatherOf(recipe)}</span>
                <span className="badge">{recipe.drawn ? "Dynamic" : "Preset"}</span>
              </p>
              <p>{text.landscape}</p>
              <p>{text.change}</p>
              <p>{text.feature}</p>
              {text.influence && <p>{text.influence}</p>}
              <p className="small quiet">{text.why}</p>
            </>
          ) : (
            <Message tone="warn">
              Couldn’t show this world’s picture. Your library and discoveries are safe.
            </Message>
          )}
          <ol className="world-steps small" aria-label="How it changed">
            {STAGES.map((label, step) => (
              <li key={label} data-done={step <= stage ? "" : undefined}>
                {label}
                {step > stage && <span className="quiet"> (not yet)</span>}
              </li>
            ))}
          </ol>
          {medium === "book" && (
            <p className="small quiet">
              {moons
                ? `${moons} ${moons === 1 ? "moon" : "moons"}: one for every ${MOON_PAGES} pages in your edition, up to six.`
                : "No moons. Add a page count to your edition to see some."}
            </p>
          )}
          {recipe && !isForming && (
            <div className="row">
              <Button icon="random" onClick={() => setIsOpen(true)}>
                Change this world
              </Button>
              {before && <Button onClick={() => void undo()}>Undo the last change</Button>}
            </div>
          )}
        </div>
      </section>
      <Notice>{notice}</Notice>
      {problem && <Message tone="bad">{problem}</Message>}
      <Redesign
        world={world}
        isDynamic={isDynamic}
        open={isOpen}
        onClose={() => setIsOpen(false)}
        onSaved={(next) => {
          setProblem(null);
          const isAsked = next.world?.isForming === true;
          if (isAsked) setAsked(recipe);
          else setBefore(recipe);
          onChange(next);
          setNotice(isAsked ? null : "World updated.");
          // The button that opened the dialog is gone while the planet forms.
          if (isAsked) rescueFocus(() => view.current);
        }}
      />
      {recipe && !isForming && previews.length > 0 && (
        <Scene
          small
          home={{ recipe, influence, stage }}
          residents={previews}
          label={`On the ground: ${previews.map((item) => item.name).join(", ")} beside ${landmarkOf(recipe)}`}
        />
      )}
      {recipe && !isForming && !influence && (
        <Influence
          bookId={bookId}
          own={recipe.motif}
          onChosen={(next) => {
            onChange(next);
            // A world never repeats what stayed with the reader, so that earlier look is gone for good.
            if (before?.motif === next.world?.influence) setBefore(null);
            setNotice("Added. Look for it on the horizon.");
            rescueFocus(() => view.current);
          }}
        />
      )}
      <SystemView bookId={bookId} />
      <section className="stack" aria-labelledby="residents-title">
        <h2 id="residents-title">Who lives here</h2>
        <Paged<JournalPage> path={`/journal?book=${bookId}&sort=found`} what="residents">
          {({ specimens }) =>
            specimens.length ? (
              <SpecimenList specimens={specimens} />
            ) : (
              <p className="quiet">
                Nobody yet. Start or finish this to find plants, and write an essay about it to find a
                creature.
              </p>
            )
          }
        </Paged>
      </section>
    </>
  );
}

interface InfluenceProps {
  bookId: string;
  own: MotifKey;
  onChosen: (next: BookWorld) => void;
}

/** One optional choice that leaves the reader's mark on a world. */
function Influence({ bookId, own, onChosen }: InfluenceProps) {
  const [motif, setMotif] = useState<MotifKey | "">("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!motif) {
      setError("Choose something first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onChosen(await api<BookWorld>("PUT", `/worlds/${bookId}/influence`, { motif }));
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  return (
    <details className="card">
      <summary>
        <strong>What stayed with you?</strong> <span className="quiet">Optional</span>
      </summary>
      <form
        className="stack-tight"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void save();
        }}
      >
        <Field
          label="Something to add to this world"
          hint="It’ll appear in the distance and may inspire later discoveries. You can only choose once."
          error={error}
        >
          {(control) => (
            <select
              {...control}
              value={motif}
              onChange={(event) => setMotif(event.target.value as MotifKey | "")}
            >
              <option value="">Choose one</option>
              {MOTIF_KEYS.filter((key) => key !== own).map((key) => (
                <option key={key} value={key}>
                  {motifOf(key).label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div>
          <Button type="submit" busy={busy}>
            Add it to this world
          </Button>
        </div>
      </form>
    </details>
  );
}

function SystemView({ bookId }: { bookId: string }) {
  const { data, error, loading, reload } = useResource<System>(`/worlds/${bookId}/system`);
  if (!data) {
    return error ? (
      <Message tone="bad">
        <p>Couldn’t show the other worlds in this system. {error}</p>
        <div>
          <Button busy={loading} onClick={() => void reload()}>
            Try again
          </Button>
        </div>
      </Message>
    ) : null;
  }
  return (
    <>
      {data.series && (
        <Orbits
          title={`The ${data.series.name} system`}
          slots={data.series.slots}
          here={bookId}
          what="Number"
        />
      )}
      {data.contents && <Orbits title="Works in this edition" slots={data.contents.slots} what="Work" />}
    </>
  );
}

interface OrbitsProps {
  title: string;
  slots: Slot[];
  here?: string;
  what: string;
}

/** Worlds in order, from the star outward. */
function Orbits({ title, slots, here, what }: OrbitsProps) {
  return (
    <section className="stack-tight" aria-label={title}>
      <h2>{title}</h2>
      <p className="small quiet">In order, from the star outward.</p>
      <div className="sky system">
        <span className="star" aria-hidden="true" />
        <ol>
          {slots.map((slot, at) => {
            const place = slot.place === null ? "No number" : `${what} ${slot.place}`;
            const body = (
              <>
                {slot.title === null ? (
                  <span className="art-gap" aria-hidden="true" />
                ) : (
                  <Globe
                    recipe={slot.recipe}
                    isForming={slot.isForming}
                    stage={slot.stage}
                    influence={slot.influence}
                  />
                )}
                <span className="small quiet">{place}</span>
                <span>{slot.title ?? (slot.hidden ? "One you hid" : "Not in your library")}</span>
              </>
            );
            const isHere = here !== undefined && slot.bookId === here;
            return (
              <li key={slot.bookId ?? `${place}:${at}`} aria-current={isHere ? "true" : undefined}>
                {slot.bookId && !isHere ? (
                  <Link className="world-link" href={worldPath(slot.bookId)}>
                    {body}
                  </Link>
                ) : (
                  <span className="world-link">{body}</span>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
