"use client";

import { useMemo, useRef, useState } from "react";
import type { Answers } from "@/features/answers/client/use-answers";
import { useSettings } from "@/features/settings/client/settings-context";
import { messageOf } from "@/ui/api";
import { Button, ChoiceGroup, Message } from "@/ui/controls";
import { Advanced } from "@/ui/setting-row";
import { Slider } from "@/ui/slider";
import { keywordTotal } from "../shared/keywords";
import { drawGlobe, makePlanet, planetColors } from "../shared/planet";
import { drawSpecimen, makeFlora, makeKeywordFauna, specimenColors } from "../shared/specimens";
import { BALANCED, oddsOf, PRESETS, type Tuning } from "../shared/tuning";
import { Pixels } from "./art";
import { DesignMode } from "./design-mode";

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
    ? "Very realistic"
    : fantasy < 45
      ? "Mostly realistic"
      : fantasy <= 55
        ? "A mix"
        : fantasy <= 80
          ? "Mostly fantastical"
          : "Very fantastical";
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
  return `Rare ${percent(rare)}, Mythical ${percent(mythical)}`;
}

const weighed = (times: number) =>
  times === 0 ? "Ignored" : times === 1 ? "Same as other words" : `Count ${times} times as much`;

/** Invented books, so the preview shows what details do without reading the library. */
const SAMPLES = [
  "A lighthouse keeper on a storm coast writes letters to a brother across the sea and winds the harbor clock.",
  "In a mountain village under deep snow, a child finds a forest path to an old library and its broken bell.",
  "A desert caravan follows the stars to a ruined city, where a river once ran beside an orchard.",
];

/** Keywords of invented essays about them, one for each creature in the preview. */
const SAMPLE_WORDS = [
  ["promise lighthouse letter wait", "grief sea clock remember", "travel ship map drift"],
  ["learn library read child", "snow fear dark hide", "home village bread mother"],
  ["power city king rule", "freedom desert fly star", "nature river garden grow"],
].map((essays) =>
  essays.map((words) =>
    words.split(" ").map((word, at) => ({ word, kind: "noun" as const, weight: 9 - at })),
  ),
);

interface TunerProps {
  answers: Answers;
  /** Called with what to say on the page, or null when a save begins. */
  say: (said: { tone: "good"; text: string } | null) => void;
  /** A failure shows here. Called as well, for when the reader has moved on. */
  onFailed: () => void;
}

/** How new planets, Flora and Fauna are made, with a sample of what to expect. */
export function WorldTuner({ answers, say, onFailed }: TunerProps) {
  const { settings, change } = useSettings();
  const [tuning, setTuning] = useState(settings.worlds);
  const [sample, setSample] = useState(0);
  const [error, setError] = useState<string | null>(null);
  /** The last choice sent. The saved one arrives later, and a quick change back must still be sent. */
  const sent = useRef(settings.worlds);
  /** The last choice that was saved. A failed one goes back to it, so choosing it again tries again. */
  const saved = useRef(settings.worlds);
  const isSame = (one: Tuning, other: Tuning) =>
    (Object.keys(BALANCED) as (keyof Tuning)[]).every((key) => one[key] === other[key]);
  const save = (next: Tuning = tuning) => {
    if (isSame(next, sent.current)) return;
    sent.current = next;
    setError(null);
    say(null);
    change({ worlds: next })
      .then(() => {
        saved.current = next;
        if (sent.current === next) say({ tone: "good", text: "Saved." });
      })
      .catch((reason) => {
        setError(messageOf(reason));
        onFailed();
        if (sent.current !== next) return;
        sent.current = saved.current;
        setTuning((now) => (isSame(now, next) ? saved.current : now));
      });
  };
  const slider = (key: keyof Tuning) => ({
    value: tuning[key],
    onChange: (value: number) => setTuning((now) => ({ ...now, [key]: value })),
  });
  const presetOf = (one: Tuning) => PRESETS.find((known) => isSame(known.tuning, one))?.value ?? "custom";
  const preset = presetOf(tuning);
  /** The reader's own mix, kept for this visit so that trying a style does not lose it. */
  const [own, setOwn] = useState(preset === "custom" ? tuning : null);
  return (
    <div className="stack">
      <p>Choose how new planets, plants and creatures look. The ones you already have won’t change.</p>
      <DesignMode answers={answers} />
      <ChoiceGroup
        legend="Style"
        name="world-style"
        value={preset as string}
        onChange={(value) => {
          const next = PRESETS.find((one) => one.value === value)?.tuning ?? own;
          if (!next) return;
          if (preset === "custom") setOwn(tuning);
          setTuning(next);
          save(next);
        }}
        options={[
          {
            value: "natural",
            label: "Naturalist",
            hint: "Soft colors and animals you might recognize.",
          },
          { value: "balanced", label: "Balanced", hint: "Mostly natural, with the odd surprise." },
          { value: "dream", label: "Dreamlike", hint: "Bright skies, broken planets and walking houses." },
          ...(preset === "custom" || own
            ? [{ value: "custom", label: "Your own", hint: "Your choices from Advanced." }]
            : []),
        ]}
      />
      <Preview tuning={tuning} sample={sample} />
      <div>
        <Button icon="random" iconOnly="Show another example" onClick={() => setSample((now) => now + 1)} />
      </div>
      <Advanced isChanged={preset === "custom"}>
        <div className="tuner-controls">
          <Slider
            label="Fantasy"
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
            label="Match to the work or essay"
            min={0}
            max={100}
            step={5}
            text={closeness(tuning.source)}
            ends={["Loose", "Close"]}
            {...slider("source")}
            onCommit={() => save()}
          />
          <Slider
            label="Places and objects on each planet"
            min={0}
            max={4}
            text={`Up to ${tuning.detail + 2}`}
            ends={["Fewer", "More"]}
            {...slider("detail")}
            onCommit={() => save()}
          />
          <Slider
            label="Chance of rare planets"
            min={0}
            max={10}
            step={0.5}
            text={chances(tuning.planetLuck)}
            {...slider("planetLuck")}
            onCommit={() => save()}
          />
          <Slider
            label="Chance of rare Flora"
            min={0}
            max={10}
            step={0.5}
            text={chances(tuning.floraLuck)}
            {...slider("floraLuck")}
            onCommit={() => save()}
          />
          <Slider
            label="Chance of rare Fauna"
            min={0}
            max={10}
            step={0.5}
            text={chances(tuning.faunaLuck)}
            {...slider("faunaLuck")}
            onCommit={() => save()}
          />
          <Slider
            label="Keywords that shape Fauna"
            min={4}
            max={16}
            text={`${keywordTotal(500, tuning.keywordRate)} from a 500-word essay`}
            ends={["Fewer", "More"]}
            {...slider("keywordRate")}
            onCommit={() => save()}
          />
          <Slider
            label="Words in the title"
            min={0}
            max={6}
            text={weighed(tuning.titleWeight)}
            {...slider("titleWeight")}
            onCommit={() => save()}
          />
          <Slider
            label="Words about ideas, like trust or grief"
            min={1}
            max={6}
            text={weighed(tuning.ideaWeight)}
            {...slider("ideaWeight")}
            onCommit={() => save()}
          />
          <Slider
            label="Share of keywords that are verbs"
            min={0}
            max={60}
            step={1}
            text={tuning.verbShare ? `Up to ${tuning.verbShare}%` : "None"}
            {...slider("verbShare")}
            onCommit={() => save()}
          />
        </div>
      </Advanced>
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
    const creatures = SAMPLE_WORDS[sample % SAMPLE_WORDS.length]!.map(
      (words, at) => makeKeywordFauna(`${seed} fauna ${at}`, 0, home, words).recipe,
    );
    return {
      globe: { raster: drawGlobe(planet, 2), palette: planetColors(planet) },
      lives: [flora, ...creatures].map((recipe) => ({
        raster: drawSpecimen(recipe),
        palette: specimenColors(recipe),
      })),
    };
  }, [tuning, sample]);
  return (
    <div
      className="sky row tuner-preview"
      role="img"
      aria-label="An example planet with one Flora and three Fauna"
    >
      <Pixels {...art.globe} className="art-globe-medium" />
      {art.lives.map((life, at) => (
        <Pixels key={at} {...life} className="art-sprite-medium" />
      ))}
    </div>
  );
}
