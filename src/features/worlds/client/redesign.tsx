"use client";

import { useState } from "react";
import { api, messageOf } from "@/ui/api";
import { Button, CancelButton, Dialog, Field, Message } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { Slider } from "@/ui/slider";
import { CLIMATES, MOTIF_KEYS, type MotifKey, motifOf, TERRAINS } from "../shared/motifs";
import {
  climateLabel,
  describePlanet,
  type PlanetRecipe,
  SHELL_LABEL,
  SHELLS,
  TERRAIN_LABEL,
  withLandmark,
} from "../shared/planet";
import { TIER_LABEL } from "../shared/random";
import type { BookWorld, DraftInput, World } from "../shared/worlds";
import { Globe } from "./art";
import { Research } from "./research";
import { vividness } from "./tuner";

interface RedesignProps {
  world: World;
  open: boolean;
  onClose: () => void;
  onSaved: (next: BookWorld) => void;
}

/** Try other looks for a world, then keep one. */
export function Redesign({ open, onClose, world, onSaved }: RedesignProps) {
  return (
    <Dialog title={`Change the world of ${world.title}`} open={open} onClose={onClose} wide>
      <Workbench world={world} onClose={onClose} onSaved={onSaved} />
    </Dialog>
  );
}

function Workbench({ world, onClose, onSaved }: Omit<RedesignProps, "open">) {
  const { bookId, stage, moons, influence } = world;
  const [recipe, setRecipe] = useState(world.recipe);
  const [busy, setBusy] = useState<"book" | "any" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEntered({ dirty: recipe !== world.recipe, busy: busy === "save" });
  const run = async (what: NonNullable<typeof busy>, work: () => Promise<void>) => {
    if (busy) return;
    setBusy(what);
    setError(null);
    try {
      await work();
    } catch (reason) {
      setError(messageOf(reason));
    }
    setBusy(null);
  };
  const draft = (mode: DraftInput["mode"]) =>
    run(mode, async () => {
      setRecipe((await api<{ recipe: PlanetRecipe }>("POST", `/worlds/${bookId}/draft`, { mode })).recipe);
    });
  const shape = (change: Partial<PlanetRecipe>) =>
    setRecipe((now) => now && { ...now, ...change, by: "reader" as const });
  const save = () =>
    run("save", async () => {
      onSaved(await api<BookWorld>("PUT", `/worlds/${bookId}`, { recipe }));
      onClose();
    });
  const text = recipe && describePlanet(recipe, stage, influence);
  return (
    <div className="workbench">
      <div className="stack-tight">
        <div className="sky">
          <Globe recipe={recipe} stage={stage} moons={moons} influence={influence} size="large" />
        </div>
        <div className="row">
          <Button
            data-autofocus=""
            icon="random"
            busy={busy === "book"}
            data-tip="Another look at its places and objects"
            onClick={() => void draft("book")}
          >
            Randomize
          </Button>
          <Button
            icon="new"
            busy={busy === "any"}
            data-tip="Something that need not match its details"
            onClick={() => void draft("any")}
          >
            Surprise me
          </Button>
        </div>
        <Research bookId={bookId} onFound={() => void draft("book")} />
        <div role="status" className="small">
          {recipe && text && (
            <>
              <p>
                <span className="badge">{TIER_LABEL[recipe.tier]}</span> {text.landscape} {text.feature}
              </p>
              <p className="quiet">{text.why}</p>
            </>
          )}
        </div>
      </div>
      <div className="stack-tight">
        {recipe && (
          <>
            <Choice
              label="Landmark"
              value={recipe.motif}
              options={MOTIF_KEYS.filter((key) => key !== influence).map((key) => [key, motifOf(key).label])}
              onChange={(motif) => setRecipe(withLandmark(recipe, motif as MotifKey))}
            />
            <Choice
              label="Weather"
              value={recipe.climate}
              options={CLIMATES.map((key) => [key, climateLabel(key)])}
              onChange={(climate) => shape({ climate: climate as PlanetRecipe["climate"] })}
            />
            <Choice
              label="Land"
              value={recipe.terrain}
              options={TERRAINS.map((key) => [key, TERRAIN_LABEL[key]])}
              onChange={(terrain) => shape({ terrain: terrain as PlanetRecipe["terrain"] })}
            />
            <Choice
              label="Shape"
              value={recipe.shell}
              options={SHELLS.map((key) => [key, SHELL_LABEL[key]])}
              onChange={(shell) => shape({ shell: shell as PlanetRecipe["shell"] })}
            />
            <Slider
              label="Colors"
              min={0}
              max={100}
              step={5}
              value={recipe.color ?? 50}
              text={vividness(recipe.color ?? 50)}
              ends={["Muted", "Vivid"]}
              onChange={(color) => shape({ color: color === 50 ? undefined : color })}
            />
          </>
        )}
        <p className="small quiet">Flora and Fauna that already live here stay as they are.</p>
        {error && <Message tone="bad">{error}</Message>}
        <div className="row">
          <Button
            kind="primary"
            busy={busy === "save"}
            aria-disabled={recipe === world.recipe}
            onClick={() => void save()}
          >
            Keep this look
          </Button>
          <CancelButton />
          <Button
            kind="quiet"
            aria-disabled={recipe === world.recipe}
            onClick={() => setRecipe(world.recipe)}
          >
            Start over
          </Button>
        </div>
      </div>
    </div>
  );
}

interface ChoiceProps {
  label: string;
  value: string;
  options: (readonly [value: string, label: string])[];
  onChange: (value: string) => void;
}

function Choice({ label, value, options, onChange }: ChoiceProps) {
  return (
    <Field label={label}>
      {(control) => (
        <select {...control} value={value} onChange={(event) => onChange(event.target.value)}>
          {options.map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
