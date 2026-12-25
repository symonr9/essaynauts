"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { displayTitle } from "@/features/essays/shared/essays";
import { BackLink } from "@/ui/back-link";
import { PageTop } from "@/ui/page-top";
import { api, ApiError, messageOf } from "@/ui/api";
import { shownDay } from "@/features/library/shared/dates";
import { Button, DiscardButton, Field, Message, useEntered } from "@/ui/controls";
import { Loaded } from "@/ui/loaded";
import { rescueFocus } from "@/ui/rescue-focus";
import { useDraft } from "@/ui/use-draft";
import { useResource } from "@/ui/use-resource";
import { motifOf } from "../shared/motifs";
import { naturalHistoryOf } from "../shared/natural-history";
import { TIER_LABEL } from "../shared/random";
import type { SpecimenRecipe } from "../shared/specimens";
import { shownName, type SpecimenPage } from "../shared/worlds";
import { Portrait, Scene, SpecimenLink, worldPath } from "./art";
import { KIND_LABEL } from "./journal-page";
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
    <Loaded resource={resource} what="this discovery">
      {(specimen) => (
        <SpecimenDetails specimen={specimen} onSaved={resource.set} onReload={resource.reload} />
      )}
    </Loaded>
  );
}

const SIZES: Record<SpecimenRecipe["size"], string> = {
  tiny: "Tiny. It could stand on a fingernail.",
  small: "Small. It would fit in two hands.",
  medium: "Medium, about knee high.",
  large: "Large. It looks down at doorways.",
  vast: "Vast. Weather collects around it.",
};

/** Every trait this kind has, in the order a naturalist would ask. */
function traitsOf(recipe: SpecimenRecipe): Record<string, string> {
  const { habitat, habit } = recipe;
  const place = { Size: SIZES[recipe.size], Habitat: habitat };
  return recipe.kind === "flora"
    ? { ...place, "Growth habit": habit, Light: recipe.light, Moisture: recipe.moisture }
    : {
        ...place,
        Movement: recipe.movement,
        Temperament: recipe.temperament,
        Habit: habit,
        Diet: recipe.diet,
      };
}

/** The themes it grew from, by where they came from. */
function originsOf({ roots = [] }: SpecimenRecipe): Record<string, string> {
  const from = (place: "essay" | "book") =>
    roots
      .filter((root) => root.from === place)
      .map(({ motif }) => motifOf(motif).label)
      .join(". ");
  const [essay, book] = [from("essay"), from("book")];
  return { ...(essay && { "From the essay": essay }), ...(book && { "From its sources": book }) };
}

interface DetailsProps extends ObservationProps {
  /** Smaller pictures, and no heading of its own, for a modal that already names it. */
  compact?: boolean;
}

/** Everything about one discovery, with the reader's own observations below. */
export function SpecimenDetails({ compact, ...props }: DetailsProps) {
  return (
    <>
      <Spread specimen={props.specimen} compact={compact} />
      <Observation {...props} />
    </>
  );
}

function Spread({ specimen, compact }: { specimen: SpecimenPage; compact?: boolean }) {
  const { recipe, book, essay, home, encounters, tier, kind, name } = specimen;
  const [first] = encounters;
  return (
    <article className={compact ? "stack" : "panel stack"}>
      <div className="journal-spread" data-compact={compact || undefined}>
        <div className="sky">
          <Portrait specimen={specimen} size={compact ? "medium" : "large"} moving label={recipe?.shape} />
        </div>
        <div className="stack">
          <div className="stack-tight">
            {!compact && <h1>{shownName(specimen)}</h1>}
            {specimen.nickname && <p className="quiet">{name}</p>}
            <p>
              <span className="badge">
                {TIER_LABEL[tier]} {KIND_LABEL[kind]}
              </span>
            </p>
          </div>
          {recipe ? (
            <>
              <p>{recipe.shape}</p>
              <p>{recipe.quirk}</p>
              {recipe.power && <p>{recipe.power}</p>}
              <Traits traits={{ ...traitsOf(recipe), ...originsOf(recipe) }} />
            </>
          ) : (
            <Message tone="warn">Its picture and traits cannot be shown. Your observations are safe.</Message>
          )}
          <p className="small">
            {book ? (
              <>
                Lives in <Link href={worldPath(book.id)}>{book.title}</Link>
              </>
            ) : specimen.inHidden ? (
              "Lives in a hidden work"
            ) : (
              "Belongs to no source"
            )}
            {" · Found on "}
            {shownDay(specimen.foundAt)}
            {essay && (
              <>
                {" · Found while writing "}
                <Link href={`/essays/${essay.id}`}>{displayTitle(essay.title)}</Link>
              </>
            )}
          </p>
        </div>
      </div>
      {recipe && (
        <section className="stack-tight" aria-labelledby={`${specimen.id}-history`}>
          <h2 id={`${specimen.id}-history`}>Natural history</h2>
          <Traits traits={naturalHistoryOf(recipe)} />
        </section>
      )}
      {recipe && (
        <Scene
          small={compact}
          home={home}
          residents={first ? [specimen, first.partner] : [specimen]}
          label={[`${name} where it lives.`, recipe.power, first && `${first.partner.name} is nearby.`]
            .filter(Boolean)
            .join(" ")}
        />
      )}
      {encounters.length > 0 && (
        <section className="stack-tight" aria-labelledby="encounters-title">
          <h2 id="encounters-title">Seen together</h2>
          <ul className="stack-tight">
            {encounters.map(({ text, partner }) => (
              <li key={`${partner.id}:${text}`} className="row">
                <SpecimenLink specimen={partner} />
                <span className="grow">{text}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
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
    rescueFocus(() => form.current?.querySelector<HTMLElement>("[type=submit]"));
  };
  return (
    <form
      ref={form}
      className="panel stack"
      aria-label="Your observations"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void save();
      }}
    >
      <h2>Your observations</h2>
      <Field label="Nickname" hint="Its species name stays the same.">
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
      {draft.restored && <Message>These changes are from your earlier visit and are not saved yet.</Message>}
      {draft.outdated && (
        <Message tone="warn">
          Something you are changing here was also changed elsewhere. Saving replaces it with what you see.
        </Message>
      )}
      {error && (
        <Message tone="bad">
          <p>{error.text} What you typed is still here.</p>
          {error.stale && (
            <div>
              <Button onClick={() => void reload()}>Load the newer version</Button>
            </div>
          )}
        </Message>
      )}
      <div className="row">
        <Button type="submit" kind="primary" busy={busy}>
          Save
        </Button>
        <DiscardButton
          dirty={draft.dirty}
          label="Discard changes"
          busy={busy}
          onDiscard={() => {
            draft.clear();
            setError(null);
            rescueFocus(() => form.current?.querySelector<HTMLElement>("[type=submit]"));
          }}
        >
          What you saved before stays as it is.
        </DiscardButton>
        <span role="status" className="small">
          {draft.dirty ? "Not saved yet" : done ? "Saved" : ""}
        </span>
      </div>
    </form>
  );
}
