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
import { climateLabel, describePlanet, MOON_PAGES, type PlanetRecipe } from "../shared/planet";
import { TIER_LABEL } from "../shared/random";
import type { BookWorld, JournalPage, Slot, System, World } from "../shared/worlds";
import { Globe, Scene, worldPath } from "./art";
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
      {({ world, waiting }) => (
        <>
          {waiting > 0 && (
            <Message>
              <p>
                {world
                  ? "Something new is waiting to be seen here."
                  : "This world came with an import, and you have not seen it yet."}
              </p>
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

function Landscape({ world, onChange }: { world: World; onChange: (next: BookWorld) => void }) {
  const { recipe, stage, influence, moons, previews, bookId, title, medium } = world;
  const text = recipe && describePlanet(recipe, stage, influence);
  const view = useRef<HTMLElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  /** How the world looked before the last change, for as long as this page is open. */
  const [before, setBefore] = useState<PlanetRecipe | null>(null);
  const undo = async () => {
    setProblem(null);
    try {
      onChange(await api<BookWorld>("PUT", `/worlds/${bookId}`, { recipe: before }));
      setBefore(null);
      setNotice("The earlier look is back.");
    } catch (error) {
      setNotice(null);
      setProblem(messageOf(error));
    }
    rescueFocus(() => view.current);
  };
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <>
      <section ref={view} tabIndex={-1} className="panel world-view" aria-label="This world">
        <div className="sky">
          <Globe
            recipe={recipe}
            stage={stage}
            moons={moons}
            influence={influence}
            size="medium"
            label={`The world of ${title}`}
          />
        </div>
        <div className="stack">
          {recipe && text ? (
            <>
              <p className="row">
                <span className="badge">{TIER_LABEL[recipe.tier]}</span>
                <span className="quiet">{climateLabel(recipe.climate)}</span>
              </p>
              <p>{text.landscape}</p>
              <p>{text.change}</p>
              <p>{text.feature}</p>
              {text.influence && <p>{text.influence}</p>}
              <p className="small quiet">{text.why}</p>
            </>
          ) : (
            <Message tone="warn">
              This world’s picture cannot be shown. Your library and its discoveries are safe.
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
                ? `${moons} ${moons === 1 ? "moon" : "moons"}: one for every ${MOON_PAGES} pages of your preferred edition, up to six.`
                : "No moons, because your preferred edition has no page count."}
            </p>
          )}
          {recipe && (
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
        open={isOpen}
        onClose={() => setIsOpen(false)}
        onSaved={(next) => {
          setProblem(null);
          setBefore(recipe);
          onChange(next);
          setNotice("This world has its new look.");
        }}
      />
      {recipe && previews.length > 0 && (
        <Scene
          small
          home={{ recipe, influence, stage }}
          residents={previews}
          label={`On the ground: ${previews.map((item) => item.name).join(", ")} beside ${motifOf(recipe.motif).landmark}`}
        />
      )}
      {recipe && !influence && (
        <Influence
          bookId={bookId}
          own={recipe.motif}
          onChosen={(next) => {
            onChange(next);
            // A world never repeats what stayed with the reader, so that earlier look is gone for good.
            if (before?.motif === next.world?.influence) setBefore(null);
            setNotice("Added. Look at the horizon.");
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
                Nobody yet. Starting and finishing each bring a plant. Essays about it bring creatures.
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
          hint="It appears in the distance, and later discoveries may take after it. Everything already here stays the same. You can choose once."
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
        <p>The other worlds in this system could not be shown. {error}</p>
        <div>
          <Button busy={loading} onClick={() => void reload()}>
            Retry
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
      <div className="sky system" data-theme="night">
        <span className="star" aria-hidden="true" />
        <ol>
          {slots.map((slot, at) => {
            const place = slot.place === null ? "No number" : `${what} ${slot.place}`;
            const body = (
              <>
                {slot.title === null ? (
                  <span className="art-gap" aria-hidden="true" />
                ) : (
                  <Globe recipe={slot.recipe} stage={slot.stage} influence={slot.influence} />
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
