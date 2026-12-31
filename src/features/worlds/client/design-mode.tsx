"use client";

import { useRef, useState } from "react";
import type { Answers } from "@/features/answers/client/use-answers";
import {
  type AnswersChange,
  type AnswerSettings,
  canAnswer,
  HOURLY,
  modelLabel,
} from "@/features/answers/shared/answers";
import { PlaceLink } from "@/features/settings/client/place";
import { api, messageOf } from "@/ui/api";
import { Button, ChoiceGroup, Message } from "@/ui/controls";
import { SwitchRow } from "@/ui/setting-row";
import { Slider } from "@/ui/slider";
import { useDesignLine } from "./design-line";

const MODES = [
  {
    value: "dynamic",
    label: "Dynamic",
    hint: "Makes new planets, Flora and Fauna for your works and essays.",
  },
  { value: "preset", label: "Preset", hint: "Picks from the built-in designs." },
] as const;
const SPARSE = 5;

/** Whether new planets, Flora and Fauna are designed for their source or picked from the built-in set, and how many may be made in an hour. */
export function DesignMode({ answers }: { answers: Answers }) {
  const { line } = useDesignLine();
  const [error, setError] = useState<string | null>(null);
  const settings = answers.data;
  /** What the reader chose, shown until it is saved. */
  const [chosen, setChosen] = useState<Partial<AnswerSettings["designs"]>>({});
  /** What was sent last, which is what the library will hold once every save has ended. */
  const sent = useRef<Partial<AnswerSettings["designs"]>>({});
  if (!settings) return null;
  if (!canAnswer(settings)) {
    return (
      <p>
        New planets, Flora and Fauna come from the presets. <PlaceLink to="answers">Set up AI</PlaceLink> to
        get a new design for each one.
      </p>
    );
  }
  const saved = settings.designs;
  const designs = { ...saved, ...chosen };
  const save = (change: NonNullable<AnswersChange["designs"]>) => {
    setError(null);
    setChosen((now) => ({ ...now, ...change }));
    const mine = { ...sent.current, ...change };
    sent.current = mine;
    answers
      .save(() => api("PATCH", "/answers", { designs: change }))
      .catch((reason: unknown) => {
        setError(messageOf(reason));
        if (sent.current === mine) sent.current = {};
      })
      // A later choice may still wait for its turn, so only what this save sent makes way for what is saved.
      .finally(() =>
        setChosen((now) =>
          Object.fromEntries(
            Object.entries(now).filter(([key, value]) => change[key as keyof typeof change] !== value),
          ),
        ),
      );
  };
  const waiting = line?.waiting ?? 0;
  return (
    <div className="stack">
      <ChoiceGroup
        legend="New planets, Flora and Fauna"
        name="design-mode"
        value={designs.mode}
        onChange={(mode) => save({ mode })}
        options={MODES.map((mode) =>
          mode.value === "dynamic"
            ? {
                ...mode,
                hint: `${mode.hint} Sends the title and keywords of a work or essay, a work’s type and creator, up to three themes that match your notes, and names of earlier designs to ${modelLabel(settings)}. When Fauna evolve or finds become friends, it also sends their designs, the kind of planet and earlier friendship lines.`,
              }
            : mode,
        )}
      />
      {designs.mode === "dynamic" && (
        <>
          <SwitchRow
            label="Limit designs per hour"
            hint={designs.hourly === null ? "Everything that waits gets a design." : undefined}
            checked={designs.hourly !== null}
            onChange={(isLimited) => save({ hourly: isLimited ? HOURLY.usual : null })}
          />
          {designs.hourly !== null && (
            <Slider
              label="Hourly limit"
              min={SPARSE}
              max={HOURLY.most}
              step={SPARSE}
              value={designs.hourly}
              text={`Up to ${designs.hourly} an hour`}
              onChange={(hourly) => setChosen((now) => ({ ...now, hourly }))}
              onCommit={() =>
                designs.hourly !== { ...saved, ...sent.current }.hourly && save({ hourly: designs.hourly })
              }
            />
          )}
          <div className="row">
            <Button aria-pressed={designs.paused} onClick={() => save({ paused: !designs.paused })}>
              {designs.paused ? "Resume" : "Pause"}
            </Button>
            <p className="small quiet">
              {line ? `${line.sent} sent in the last hour` : ""}
              {waiting > 0 && `, ${waiting} waiting`}
            </p>
          </div>
          {line?.hold?.why === "failed" && <Message tone="warn">{line.hold.message}</Message>}
        </>
      )}
      {error && <Message tone="bad">{error}</Message>}
    </div>
  );
}
