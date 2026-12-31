"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { displayTitle } from "@/features/essays/shared/essays";
import { BackLink } from "@/ui/back-link";
import { useWindow } from "@/ui/in-window";
import { useReplace } from "@/ui/item-window";
import type { IconName } from "@/ui/icon";
import { InWindowPart, PageTop, WINDOW_TITLE } from "@/ui/page-top";
import { keptAt, leaveFor } from "@/ui/use-kept";
import { PageHeader } from "@/features/help/client/page-header";
import { api, ApiError, messageOf } from "@/ui/api";
import { shownDay } from "@/features/library/shared/dates";
import { Button, DiscardButton, Field, Message } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { Loaded } from "@/ui/loaded";
import { rescueFocus } from "@/ui/rescue-focus";
import { useDraft } from "@/ui/use-draft";
import { useResource } from "@/ui/use-resource";
import { HISTORY, HISTORY_LABEL, PLANT_HISTORY, PLANT_HISTORY_LABEL } from "../shared/drawn";
import { type Part, reasonsFor } from "../shared/menagerie/choose";
import type { Look } from "../shared/menagerie/creatures";
import { motifOf } from "../shared/motifs";
import { naturalHistoryOf } from "../shared/natural-history";
import { TIER_LABEL } from "../shared/random";
import { drawSpecimen, specimenColors, type SpecimenRecipe } from "../shared/specimens";
import { type JournalOrder, KIND_LABEL, shownName, type SpecimenPage } from "../shared/worlds";
import { Habitat, Portrait, Scene, SpecimenLink, planetPath } from "./art";
import { PlaceButton } from "./place-button";
import { Forms, HoldButton } from "./forms";
import { ChangeDesign } from "./change-design";
import { FavoriteButton } from "./favorite";
import { JOURNAL_STEPS, type JournalSteps, markSeen, showedEntry, turnJournal } from "./journal-place";
import { savePicture } from "./save-picture";
import { Forming } from "./design-line";
import { Settling } from "./settling";

export function SpecimenPageView({ id }: { id: string }) {
  return (
    <>
      <PageTop back={<BackLink home="/journal" />} />
      <Settling>
        <Entry key={id} id={id} />
      </Settling>
    </>
  );
}

function Entry({ id }: { id: string }) {
  const resource = useResource<SpecimenPage>(`/journal/${id}`);
  return (
    <Loaded resource={resource} what="this find">
      {(specimen) => (
        <SpecimenDetails specimen={specimen} onSaved={resource.set} onReload={resource.reload} />
      )}
    </Loaded>
  );
}

const SIZES: Record<SpecimenRecipe["size"], string> = {
  tiny: "Tiny, smaller than your thumb",
  small: "Small enough to hold in two hands",
  medium: "Medium, about as big as a dog",
  large: "Large, about as big as a car",
  vast: "Enormous, as big as a house or bigger",
};

/** The rest of what sets it apart, with a short label for each. */
function traitsOf(recipe: SpecimenRecipe): Record<string, string> {
  if (recipe.kind === "fauna" && recipe.drawn) {
    const { size, personality, moves, eats } = recipe.drawn;
    return { Size: size, Personality: personality, Moves: moves, Eats: eats };
  }
  if (recipe.kind === "flora" && recipe.drawn) {
    const { size, light, water } = recipe.drawn;
    return { Size: size, Light: light, Water: water };
  }
  const size = { Size: SIZES[recipe.size] };
  return recipe.kind === "flora"
    ? { ...size, Light: recipe.light, Water: recipe.moisture }
    : { ...size, Personality: recipe.temperament, Moves: recipe.movement, Eats: recipe.diet };
}

function historyOf(recipe: SpecimenRecipe): Record<string, string> {
  if (!recipe.drawn) return naturalHistoryOf(recipe);
  if (recipe.kind === "flora") {
    const { history } = recipe.drawn;
    return Object.fromEntries(PLANT_HISTORY.map((key) => [PLANT_HISTORY_LABEL[key], history[key]]));
  }
  const { history } = recipe.drawn;
  return Object.fromEntries(HISTORY.map((key) => [HISTORY_LABEL[key], history[key]]));
}

/** The themes it grew from, by where they came from. */
function originsOf({ roots = [] }: SpecimenRecipe): Record<string, string> {
  const from = (place: "essay" | "book") =>
    roots
      .filter((root) => root.from === place)
      .map(({ motif }) => motifOf(motif).label)
      .join("; ");
  const [essay, book] = [from("essay"), from("book")];
  return {
    ...(essay && { "Inspired by the essay": essay }),
    ...(book && { "Inspired by its sources": book }),
  };
}

/** Everything about one discovery, with the reader's own observations below. */
function SpecimenDetails(props: ObservationProps) {
  const isInWindow = useWindow() !== null;
  const { id, isNew, isForming } = props.specimen;
  useEffect(() => {
    if (isNew && !isForming) markSeen([id]);
  }, [id, isNew, isForming]);
  useEffect(() => showedEntry(id), [id]);
  return (
    <>
      {isInWindow && <PageHeader title={shownName(props.specimen)} joined />}
      {/* A window already names it, and has room for smaller pictures. */}
      <Spread specimen={props.specimen} compact={isInWindow} />
      <Observation {...props} />
    </>
  );
}

/** The step that led to the entry shown now. Its button keeps focus, so the reader can press it again. */
let lastStep: { label: string; to: string } | null = null;
const keepStep = (step: typeof lastStep) => void (lastStep = step);

/** The finds before and after one, each with its spread. */
function placesAround({ pages }: JournalOrder, id: string) {
  const all = pages.flatMap((ids, at) => ids.map((one) => ({ id: one, page: at + 1 })));
  const at = all.findIndex((one) => one.id === id);
  return at < 0 ? null : { [-1]: all[at - 1], 1: all[at + 1] };
}

/** The discoveries before and after this one, while its window is over the Field Journal. */
function Neighbors({ id }: { id: string }) {
  const shown = useWindow();
  const replace = useReplace();
  const buttons = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => void (isHere.current = false);
  }, []);
  useEffect(() => {
    const step = lastStep;
    lastStep = null;
    // The window moved focus to its middle while the entry loaded. A reader who went elsewhere since stays there.
    if (step?.to === id && document.activeElement?.matches("body, .window-body"))
      buttons.current
        ?.querySelector<HTMLElement>(`[aria-label="${step.label}"]`)
        ?.focus({ preventScroll: true });
  }, [id]);
  const isOver = shown?.under === "/journal";
  const [steps, setSteps] = useState(() => keptAt<JournalSteps>(JOURNAL_STEPS));
  const read = useCallback(async (from: JournalSteps) => {
    const order = await api<JournalOrder>("GET", `/spreads/order?${from.query}`);
    const next = { ...from, order };
    // The window may have closed meanwhile, and the journal then left another question.
    if (!isHere.current) return null;
    leaveFor(JOURNAL_STEPS, next);
    setSteps(next);
    return order;
  }, []);
  useEffect(() => {
    // Read before the reader can change the find, which may take it off a filtered list. A step tries again.
    if (isOver && steps && !steps.order) read(steps).catch(() => {});
  }, [isOver, steps, read]);
  if (!isOver || !steps || steps.total < 2) return null;
  const around = steps.order && placesAround(steps.order, id);
  if (steps.order && !around) return null;
  const go = async (label: string, by: -1 | 1) => {
    setProblem(null);
    setBusy(true);
    try {
      const order = steps.order ?? (await read(steps));
      const to = order && placesAround(order, id)?.[by];
      if (!to) return;
      turnJournal(to.page, id);
      keepStep({ label, to: to.id });
      replace(`/journal/${to.id}`);
    } catch (reason) {
      setProblem(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };
  const hasStep = (by: -1 | 1) => !around || around[by] !== undefined;
  const step = (label: string, icon: IconName, by: -1 | 1) => (
    <Button
      kind="quiet"
      icon={icon}
      iconOnly={label}
      busy={busy}
      aria-disabled={!hasStep(by)}
      // Read with the button, so a screen reader hears which entry a step led to.
      aria-describedby={WINDOW_TITLE}
      onClick={() => void go(label, by)}
    />
  );
  return (
    <div ref={buttons} className="item-steps" role="group" aria-label="Other finds">
      {problem && (
        <span role="alert" className="small field-error">
          {problem}
        </span>
      )}
      {step("Previous find", "back", -1)}
      {step("Next find", "next", 1)}
    </div>
  );
}

function Spread({ specimen, compact }: { specimen: SpecimenPage; compact?: boolean }) {
  const { recipe, book, essay, home, planet, friends, tier, kind, name } = specimen;
  // Only someone who still lives there can stand beside it.
  const near = planet && friends.find(({ friend }) => friend.planet?.id === planet.id)?.friend;
  const look = recipe?.kind === "fauna" ? recipe.look : undefined;
  const grown = recipe?.kind === "fauna" ? recipe.grown : undefined;
  const drawn = recipe?.drawn;
  const { isForming } = specimen;
  return (
    <article className={compact ? "stack" : "panel stack"} data-creature tabIndex={-1}>
      <div className="journal-spread" data-compact={compact || undefined}>
        <div className="sky">
          {look && !isForming ? (
            <Habitat look={look} grown={grown} small={compact} />
          ) : (
            <Portrait
              specimen={specimen}
              size={compact ? "medium" : "large"}
              moving
              label={isForming ? "Its silhouette" : recipe?.shape}
            />
          )}
        </div>
        <div className="stack">
          <div className="stack-tight">
            {!compact && <h1>{shownName(specimen)}</h1>}
            {specimen.nickname && <p className="quiet">{name}</p>}
            <div className="row">
              <span className="badge">
                {TIER_LABEL[tier]} {KIND_LABEL[kind]}
              </span>
              {recipe && !isForming && <span className="badge">{drawn ? "Dynamic" : "Preset"}</span>}
              <FavoriteButton find={specimen} name={shownName(specimen)} />
              <PlaceButton find={specimen} />
              <HoldButton specimen={specimen} />
              {recipe && !isForming && <SaveButton recipe={recipe} name={name} />}
            </div>
          </div>
          {isForming ? (
            <Forming
              kind={kind}
              id={specimen.id}
              isAway={kind === "fauna" && !essay}
              hasDesign={drawn !== undefined}
            />
          ) : recipe ? (
            <>
              <p>
                {drawn ? drawn.about : [recipe.shape, recipe.habitat, recipe.habit, recipe.quirk].join(" ")}
              </p>
              {grown && <p>{grown.text}</p>}
              {recipe.power && <p>{recipe.power}</p>}
              {specimen.isEvolving && <p>Something is changing. Its next form is on its way.</p>}
              <Traits traits={{ ...traitsOf(recipe), ...(!drawn && originsOf(recipe)) }} />
            </>
          ) : (
            <Message tone="warn">Couldn’t show its picture and traits. Your observations are safe.</Message>
          )}
          <p className="small">
            {planet ? (
              <>
                Lives on <Link href={planetPath(planet.id)}>{planet.name}</Link>
              </>
            ) : (
              "Not placed yet"
            )}
            {" · Found on "}
            {shownDay(specimen.foundAt)}
            {book ? (
              <>
                {" from "}
                <Link href={`/library/${book.id}`}>{book.title}</Link>
              </>
            ) : (
              specimen.inHidden && " from a hidden work"
            )}
            {essay && (
              <>
                {" while writing "}
                <Link href={`/essays/${essay.id}`}>{displayTitle(essay.title)}</Link>
              </>
            )}
          </p>
          <ChangeDesign specimen={specimen} canDesign={specimen.canDesign} />
        </div>
      </div>
      <Forms specimen={specimen} />
      {!isForming && (look || drawn) && specimen.keywords.length > 0 && (
        <Origins look={look} specimen={specimen} />
      )}
      {recipe && !isForming && (
        <section className="stack-tight" aria-labelledby={`${specimen.id}-history`}>
          <h2 id={`${specimen.id}-history`}>Natural history</h2>
          <Traits traits={historyOf(recipe)} />
        </section>
      )}
      {recipe && !isForming && (
        <Scene
          small={compact}
          home={home?.recipe && !home.isForming ? { ...home, recipe: home.recipe } : null}
          residents={near ? [specimen, near] : [specimen]}
          label={[`${name} where it lives.`, recipe.power, near && `${near.name} is nearby.`]
            .filter(Boolean)
            .join(" ")}
        />
      )}
      {friends.length > 0 && (
        <section className="stack-tight" aria-labelledby={`${specimen.id}-friends`}>
          <h2 id={`${specimen.id}-friends`}>Friends</h2>
          <ul className="friends">
            {friends.map(({ friend, since }) => (
              <li key={friend.id}>
                <SpecimenLink specimen={friend}>
                  <span className="small quiet"> Since {shownDay(since)}</span>
                </SpecimenLink>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

function SaveButton({ recipe, name }: { recipe: SpecimenRecipe; name: string }) {
  const [hasFailed, setFailed] = useState(false);
  return (
    <>
      <Button
        kind="quiet"
        icon="download"
        iconOnly="Save as picture"
        onClick={() => {
          setFailed(false);
          savePicture(drawSpecimen(recipe), specimenColors(recipe), name).catch(() => setFailed(true));
        }}
      />
      {hasFailed && (
        <span role="alert" className="small field-error">
          Couldn’t save the picture. Try again.
        </span>
      )}
    </>
  );
}

const PART_LABEL: Record<Part, string> = {
  creature: "Creature",
  head: "Head",
  item: "Carries",
  beside: "Beside it",
  place: "Lives",
  pattern: "Pattern",
};
/** Which of the essay's words led to each part of its picture, then all of them. */
function Origins({ look, specimen: { id, keywords } }: { look: Look | undefined; specimen: SpecimenPage }) {
  const reasons = (look ? Object.entries(reasonsFor(look, keywords)) : []) as [Part, string[]][];
  return (
    <section className="stack-tight" aria-labelledby={`${id}-words`}>
      <h2 id={`${id}-words`}>From your words</h2>
      {reasons.length > 0 && (
        <Traits
          traits={Object.fromEntries(
            reasons.map(([part, words]) => [PART_LABEL[part], words.slice(0, 6).join(", ")]),
          )}
        />
      )}
      <details>
        <summary>All {keywords.length} keywords</summary>
        <p className="small">{keywords.join(", ")}</p>
      </details>
    </section>
  );
}

function Traits({ traits }: { traits: Record<string, string> }) {
  return (
    <dl className="traits">
      {Object.entries(traits).map(([trait, value]) => (
        <div key={trait}>
          <dt>{trait}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface ObservationProps {
  specimen: SpecimenPage;
  onSaved: (next: SpecimenPage) => void;
  onReload: () => Promise<void>;
}

function Observation({ specimen, onSaved, onReload }: ObservationProps) {
  const { nickname, observation } = specimen;
  const draft = useDraft(`journal:${specimen.id}`, { nickname, observation });
  const [error, setError] = useState<{ text: string; stale: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  useEntered({ dirty: draft.dirty, discard: draft.clear, busy });
  const [done, setDone] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const formId = useId();
  const saveButton = useRef<HTMLDivElement>(null);
  const isInWindow = useWindow() !== null;
  const set = (change: Partial<typeof draft.value>) => {
    setDone(false);
    draft.set(change);
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    const sent = draft.value;
    try {
      const { revision: baseRevision, id } = specimen;
      onSaved(await api<SpecimenPage>("PUT", `/journal/${id}`, { baseRevision, ...sent }));
      draft.clear(sent);
      setDone(true);
    } catch (reason) {
      const stale = reason instanceof ApiError && reason.code === "stale_revision";
      setError({ text: messageOf(reason), stale });
    } finally {
      setBusy(false);
    }
  };
  const reload = async () => {
    await onReload();
    setError(null);
    rescueFocus(() => saveButton.current?.querySelector<HTMLElement>("[type=submit]"));
  };
  return (
    <form
      ref={form}
      id={formId}
      className={isInWindow ? "stack" : "panel stack"}
      aria-label="Your observations"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void save();
      }}
    >
      <h2>Your observations</h2>
      <Field label="Nickname" hint="This won’t change its species name.">
        {(control) => (
          <input
            {...control}
            dir="auto"
            autoComplete="off"
            maxLength={80}
            value={draft.value.nickname}
            onChange={(event) => set({ nickname: event.target.value })}
          />
        )}
      </Field>
      <Field label="What you noticed">
        {(control) => (
          <textarea
            {...control}
            dir="auto"
            maxLength={10_000}
            value={draft.value.observation}
            onChange={(event) => set({ observation: event.target.value })}
          />
        )}
      </Field>
      {draft.restored && <Message>We kept your changes from last time. They aren’t saved yet.</Message>}
      {draft.outdated && (
        <Message tone="warn">This was also changed in another tab. Saving will replace that version.</Message>
      )}
      <InWindowPart slot="say">
        {error && (
          <Message tone="bad">
            <p>{error.text} Your changes are still here.</p>
            {error.stale && (
              <div>
                <Button onClick={() => void reload()}>Load the latest, keep my changes</Button>
              </div>
            )}
          </Message>
        )}
      </InWindowPart>
      <InWindowPart slot="foot">
        <div ref={saveButton} className="row">
          <Button
            type="submit"
            form={formId}
            kind="primary"
            busy={busy}
            aria-label={isInWindow ? "Save observations" : undefined}
            data-tip={isInWindow ? "Save observations" : undefined}
          >
            Save
          </Button>
          <DiscardButton
            dirty={draft.dirty}
            label="Discard changes"
            busy={busy}
            onDiscard={() => {
              draft.clear();
              setError(null);
              rescueFocus(() => saveButton.current?.querySelector<HTMLElement>("[type=submit]"));
            }}
          >
            Your last saved version won’t change.
          </DiscardButton>
          <span role="status" className="small">
            {draft.dirty ? "Unsaved changes" : done ? "Saved" : ""}
          </span>
          <Neighbors id={specimen.id} />
        </div>
      </InWindowPart>
    </form>
  );
}
