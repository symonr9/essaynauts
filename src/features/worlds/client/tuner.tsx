"use client";

import { useMemo, useRef, useState } from "react";
import { useSettings } from "@/features/settings/client/settings-context";
import { messageOf } from "@/ui/api";
import { Button, ChoiceGroup, Message } from "@/ui/controls";
import { Slider } from "@/ui/slider";
import { shapeFrom } from "../shared/fauna";
import { drawGlobe, makePlanet, planetColors } from "../shared/planet";
import { drawSpecimen, makeFauna, makeFlora } from "../shared/specimens";
import { BALANCED, oddsOf, PRESETS, type Tuning } from "../shared/tuning";
import { Pixels } from "./art";

export const vividness = (color: number) =>
  color < 20
    ? "Very muted"
    : color < 45
      ? "Muted"
      : color <= 55
        ? "Natural"
        : color <= 80
          ? "Bright"
          : "Vivid";
const fancy = (fantasy: number) =>
  fantasy < 20
    ? "True to nature"
    : fantasy < 45
      ? "Mostly natural"
      : fantasy <= 55
        ? "A mix of both"
        : fantasy <= 80
          ? "Often strange"
          : "Rarely natural";
/** How closely new discoveries take after their work or essay. */
const closeness = (source: number) =>
  source < 20
    ? "Mostly chance"
    : source < 50
      ? "Loosely"
      : source < 75
        ? "Often"
        : source < 95
          ? "Closely"
          : "Always";
const percent = (value: number) => `${value > 0 && value < 1 ? "under 1" : Math.round(value)}%`;
function chances(luck: number): string {
  const { rare, mythical } = oddsOf(luck);
  return `×${luck}. Rare ${percent(rare)}, Mythical ${percent(mythical)}`;
}

/** Invented books, so the preview shows what details do without reading the library. */
const SAMPLES = [
  "A lighthouse keeper on a storm coast writes letters to a brother across the sea and winds the harbor clock.",
  "In a mountain village under deep snow, a child finds a forest path to an old library and its broken bell.",
  "A desert caravan follows the stars to a ruined city, where a river once ran beside an orchard.",
];

/** How new planets, Flora and Fauna are made, with a sample of what to expect. */
export function WorldTuner() {
  const { settings, change } = useSettings();
  const [tuning, setTuning] = useState(settings.worlds);
  const [sample, setSample] = useState(0);
  const [error, setError] = useState<string | null>(null);
  /** The last choice sent. The saved one arrives later, and a quick change back must still be sent. */
  const sent = useRef(settings.worlds);
  const isSame = (one: Tuning, other: Tuning) =>
    (Object.keys(BALANCED) as (keyof Tuning)[]).every((key) => one[key] === other[key]);
  const save = (next: Tuning = tuning) => {
    if (isSame(next, sent.current)) return;
    const earlier = sent.current;
    sent.current = next;
    setError(null);
    change({ worlds: next }).catch((reason) => {
      if (sent.current === next) sent.current = earlier;
      setError(messageOf(reason));
    });
  };
  const slider = (key: keyof Tuning) => ({
    value: tuning[key],
    onChange: (value: number) => setTuning((now) => ({ ...now, [key]: value })),
  });
  const preset = PRESETS.find((one) => isSame(one.tuning, tuning))?.value ?? "custom";
  const [isFine, setIsFine] = useState(preset === "custom");
  return (
    <div className="stack">
      <p className="quiet">
        These guide what you find next. Everything you already have stays as it is, and you can change a world
        from its own page.
      </p>
      <ChoiceGroup
        legend="Style"
        name="world-style"
        value={preset as string}
        onChange={(value) => {
          const next = PRESETS.find((one) => one.value === value)?.tuning;
          if (!next) return;
          setTuning(next);
          save(next);
        }}
        options={[
          {
            value: "natural",
            label: "Naturalist",
            hint: "Round worlds, soft colors and animals you might know.",
          },
          { value: "balanced", label: "Balanced", hint: "Mostly natural, with something odd now and then." },
          { value: "dream", label: "Dreamlike", hint: "Broken worlds, bright skies and walking houses." },
          ...(preset === "custom"
            ? [{ value: "custom", label: "Your own", hint: "Set with the controls below." }]
            : []),
        ]}
      />
      <Preview tuning={tuning} sample={sample} />
      <div>
        <Button icon="random" onClick={() => setSample((now) => now + 1)}>
          Another sample
        </Button>
      </div>
      <details className="card" open={isFine} onToggle={(event) => setIsFine(event.currentTarget.open)}>
        <summary>
          <strong>Fine-tune</strong>
        </summary>
        <div className="tuner-controls">
          <Slider
            label="Realistic or fantastical"
            min={0}
            max={100}
            step={5}
            text={fancy(tuning.fantasy)}
            ends={["Realistic", "Fantastical"]}
            {...slider("fantasy")}
            onCommit={() => save()}
          />
          <Slider
            label="Colors"
            min={0}
            max={100}
            step={5}
            text={vividness(tuning.color)}
            ends={["Muted", "Vivid"]}
            {...slider("color")}
            onCommit={() => save()}
          />
          <Slider
            label="Follow the source"
            min={0}
            max={100}
            step={5}
            text={closeness(tuning.source)}
            ends={["Anything goes", "Close"]}
            {...slider("source")}
            onCommit={() => save()}
          />
          <Slider
            label="Details from the work"
            min={0}
            max={4}
            text={tuning.detail ? `Up to ${tuning.detail + 2}` : "The main two"}
            ends={["Fewer", "More"]}
            {...slider("detail")}
            onCommit={() => save()}
          />
          <Slider
            label="Planet luck"
            min={0}
            max={10}
            step={0.5}
            text={chances(tuning.planetLuck)}
            {...slider("planetLuck")}
            onCommit={() => save()}
          />
          <Slider
            label="Flora luck"
            min={0}
            max={10}
            step={0.5}
            text={chances(tuning.floraLuck)}
            {...slider("floraLuck")}
            onCommit={() => save()}
          />
          <Slider
            label="Fauna luck"
            min={0}
            max={10}
            step={0.5}
            text={chances(tuning.faunaLuck)}
            {...slider("faunaLuck")}
            onCommit={() => save()}
          />
        </div>
      </details>
      {error && <Message tone="bad">{error}</Message>}
    </div>
  );
}

function Preview({ tuning, sample }: { tuning: Tuning; sample: number }) {
  const art = useMemo(() => {
    const seed = `sample ${sample}`;
    const planet = makePlanet(
      seed,
      { title: "", genre: null, tags: [], description: SAMPLES[sample % SAMPLES.length]! },
      tuning,
    );
    const { motif, far, echoes = [] } = planet;
    const motifs = [motif, ...(far ? [far.motif] : []), ...echoes.map((echo) => echo.motif)].slice(0, 4);
    const home = {
      motif,
      influence: null,
      settled: true,
      plants: [],
      roots: motifs.map((one) => ({ motif: one, from: "book" as const })),
      tuning,
    };
    const flora = makeFlora(`${seed} flora`, 0, home);
    const creatures = [0, 1, 2].map((at) =>
      makeFauna(
        `${seed} fauna ${at}`,
        0,
        home,
        shapeFrom(`${seed} fauna ${at}`, 0, motifs, tuning.fantasy, tuning.source),
      ),
    );
    return {
      globe: { raster: drawGlobe(planet, 2), palette: planetColors(planet) },
      lives: [flora, ...creatures].map((recipe) => ({
        raster: drawSpecimen(recipe),
        palette: recipe.colors,
      })),
    };
  }, [tuning, sample]);
  return (
    <div
      className="sky row tuner-preview"
      role="img"
      aria-label="A sample world with one Flora and three Fauna"
    >
      <Pixels {...art.globe} className="art-globe-medium" />
      {art.lives.map((life, at) => (
        <Pixels key={at} {...life} className="art-sprite-medium" />
      ))}
    </div>
  );
}
