"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { displayTitle } from "@/features/essays/shared/essays";
import { BackLink } from "@/ui/back-link";
import { useWindow } from "@/ui/in-window";
import { useReplace } from "@/ui/item-window";
import type { IconName } from "@/ui/icon";
import { InWindowPart, PageTop, WINDOW_TITLE } from "@/ui/page-top";
import { keptAt } from "@/ui/use-kept";
import { PageHeader } from "@/features/help/client/page-header";
import { api, ApiError, messageOf } from "@/ui/api";
import { shownDay } from "@/features/library/shared/dates";
import { Button, DiscardButton, Field, Message } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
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

/** Everything about one discovery, with the reader's own observations below. */
function SpecimenDetails(props: ObservationProps) {
  const isInWindow = useWindow() !== null;
  return (
    <>
      {isInWindow && <PageHeader title={shownName(props.specimen)} joined />}
      {/* A window already names it, and has room for smaller pictures. */}
      <Spread specimen={props.specimen} compact={isInWindow} />
      <Observation {...props} />
    </>
  );
}

/** The discoveries as the Field Journal shows them now, for stepping from one to the next. */
export const JOURNAL_ORDER = "journal:order";

/** The step that led to the entry shown now. Its button keeps focus, so the reader can press it again. */
let lastStep: { label: string; to: string } | null = null;

/** The discoveries before and after this one, while its window is over the Field Journal. */
function Neighbors({ id }: { id: string }) {
  const around = useWindow();
  const replace = useReplace();
  const steps = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const step = lastStep;
    lastStep = null;
    // The window moved focus to its middle while the entry loaded. A reader who went elsewhere since stays there.
    if (step?.to === id && document.activeElement?.matches("body, .window-body"))
      steps.current
        ?.querySelector<HTMLElement>(`[aria-label="${step.label}"]`)
        ?.focus({ preventScroll: true });
  }, [id]);
  if (around?.under !== "/journal") return null;
  const order = keptAt<string[]>(JOURNAL_ORDER) ?? [];
  const at = order.indexOf(id);
  if (at < 0 || order.length < 2) return null;
  const step = (label: string, icon: IconName, to: string | undefined) => (
    <Button
      kind="quiet"
      icon={icon}
      iconOnly={label}
      aria-disabled={!to}
      // Read with the button, so a screen reader hears which entry a step led to.
      aria-describedby={WINDOW_TITLE}
      onClick={() => {
        if (!to) return;
        lastStep = { label, to };
        replace(`/journal/${to}`);
      }}
    />
  );
  return (
    <div ref={steps} className="item-steps" role="group" aria-label="Other discoveries">
      {step("Previous discovery", "back", order[at - 1])}
      {step("Next discovery", "next", order[at + 1])}
    </div>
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
        <section className="stack-tight" aria-labelledby={`${specimen.id}-encounters`}>
          <h2 id={`${specimen.id}-encounters`}>Seen together</h2>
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
      <InWindowPart slot="say">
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
            What you saved before stays as it is.
          </DiscardButton>
          <span role="status" className="small">
            {draft.dirty ? "Not saved yet" : done ? "Saved" : ""}
          </span>
          <Neighbors id={specimen.id} />
        </div>
      </InWindowPart>
    </form>
  );
}
