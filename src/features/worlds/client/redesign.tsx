"use client";

import { useState } from "react";
import { api, messageOf } from "@/ui/api";
import { Button, Dialog, Field, Message } from "@/ui/controls";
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
import type { Planet, PlanetDetails } from "../shared/planets";
import type { DraftInput } from "../shared/worlds";
import { Globe } from "./art";
import { choosePlanetPreset } from "./design-line";
import { vividness } from "./tuner";

interface RedesignProps {
  planet: Planet;
  /** A model can design a new one. */
  isDynamic: boolean;
  open: boolean;
  onClose: () => void;
  /** A new design was asked for. The look it has now stays until that is ready. */
  onAsked: () => void;
  onSaved: (next: PlanetDetails) => void;
}

/** Try other looks for a planet, then keep one. */
export function Redesign({ open, onClose, planet, isDynamic, onAsked, onSaved }: RedesignProps) {
  return (
    <Dialog title={`Change ${planet.name}`} open={open} onClose={onClose} wide>
      <Workbench
        planet={planet}
        isDynamic={isDynamic}
        onClose={onClose}
        onAsked={onAsked}
        onSaved={onSaved}
      />
    </Dialog>
  );
}

function Workbench({ planet, isDynamic, onClose, onAsked, onSaved }: Omit<RedesignProps, "open">) {
  const { id, stage, moons, influence, settlers } = planet;
  // The page under this may be read again meanwhile, which changes nothing here.
  const [start] = useState(planet.recipe);
  const [recipe, setRecipe] = useState(start);
  const [busy, setBusy] = useState<"book" | "any" | "new" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEntered({ dirty: recipe !== start, busy: busy === "save" || busy === "new" });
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
      setRecipe((await api<{ recipe: PlanetRecipe }>("POST", `/planets/${id}/draft`, { mode })).recipe);
    });
  const shape = (change: Partial<PlanetRecipe>) =>
    setRecipe((now) => now && { ...now, ...change, by: "reader" as const });
  const save = () =>
    run("save", async () => {
      onSaved(await api<PlanetDetails>("PUT", `/planets/${id}`, { recipe }));
      onClose();
    });
  const design = () =>
    run("new", async () => {
      await choosePlanetPreset(id, false);
      // Before anything else can fail, since the design now comes either way.
      onAsked();
      onSaved(await api<PlanetDetails>("GET", `/planets/${id}`));
      onClose();
    });
  const text = recipe && describePlanet(recipe, stage, influence);
  return (
    <div className="workbench">
      <div className="stack-tight">
        <div className="sky">
          <Globe
            recipe={recipe}
            stage={stage}
            moons={moons}
            influence={influence}
            settlers={settlers}
            size="large"
          />
        </div>
        <div className="row" role="group" aria-label="Try another look">
          <Button
            data-autofocus=""
            icon="random"
            iconOnly="Randomize"
            busy={busy === "book"}
            data-tip="Randomize from its details"
            onClick={() => void draft("book")}
          />
          <Button
            icon="new"
            iconOnly="Surprise me"
            busy={busy === "any"}
            data-tip="Surprise me with anything"
            onClick={() => void draft("any")}
          />
          {isDynamic && (
            <Button
              icon="design"
              iconOnly="New design"
              busy={busy === "new"}
              data-tip="New Dynamic design"
              onClick={() => void design()}
            />
          )}
        </div>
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
        {/* A design is one whole. What to change part by part starts from a built-in look. */}
        {recipe?.drawn && (
          <p className="small quiet">
            To change its parts, press Randomize or Surprise me first. Both give it a preset look.
          </p>
        )}
        {recipe && !recipe.drawn && (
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
        <p className="small quiet">The Flora and Fauna here won’t change.</p>
        {error && <Message tone="bad">{error}</Message>}
        <div className="row">
          <Button
            kind="primary"
            busy={busy === "save"}
            aria-disabled={recipe === start || busy !== null}
            onClick={() => void save()}
          >
            Keep this look
          </Button>
          <Button
            kind="quiet"
            icon="retry"
            iconOnly="Start over"
            aria-disabled={recipe === start || busy !== null}
            onClick={() => setRecipe(start)}
          />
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
