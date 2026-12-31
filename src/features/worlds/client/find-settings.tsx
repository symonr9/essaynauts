"use client";

import { useState } from "react";
import type { Saving } from "@/features/settings/client/saving";
import { useSettings } from "@/features/settings/client/settings-context";
import type { Settings } from "@/features/settings/shared/settings";
import { SettingRow, SwitchRow } from "@/ui/setting-row";
import { MOST_CAPACITY, MOST_PER_FIND, type Pace, PACES } from "../shared/growth";

type Name = "worksPerPlanet" | "notesPerPlant" | "planetCapacity";
const FIELDS: { name: Name; label: string; hint: string; most: number }[] = [
  {
    name: "worksPerPlanet",
    label: "Works for a new planet",
    hint: "Your first one always brings a planet.",
    most: MOST_PER_FIND,
  },
  {
    name: "notesPerPlant",
    label: "Notes for a full-grown plant",
    hint: "Plants already growing keep the number they started with.",
    most: MOST_PER_FIND,
  },
  {
    name: "planetCapacity",
    label: "Most that can live on a planet",
    hint: "Lowering this never moves anyone out.",
    most: MOST_CAPACITY,
  },
];

const PACE_LABEL: Record<Pace, string> = { off: "Off", quiet: "Quiet", normal: "Normal", lively: "Lively" };

/** How often planets and Flora are found, how lively planets are, and how many finds a planet holds. */
export function FindSettings({ saving }: { saving: Saving }) {
  const { settings } = useSettings();
  return (
    <section className="stack-tight" aria-label="Finding and placing">
      {FIELDS.map((field) => (
        <NumberSetting key={field.name} {...field} saving={saving} value={settings[field.name]} />
      ))}
      <SettingRow
        label="Pace"
        id="pace"
        hint={
          settings.planetLife === "off"
            ? "Nothing happens on your planets, and no Fauna evolves."
            : "How often something happens on your planets."
        }
      >
        {(control) => (
          <select
            {...control}
            value={settings.planetLife}
            onChange={(event) => saving.save({ planetLife: event.target.value as Pace }).catch(() => {})}
          >
            {PACES.map((pace) => (
              <option key={pace} value={pace}>
                {PACE_LABEL[pace]}
              </option>
            ))}
          </select>
        )}
      </SettingRow>
      <SwitchRow
        label="Let Fauna evolve"
        hint="After a week on a planet and a first friend, Fauna can change. Any of them can go back to an earlier form."
        checked={settings.evolves}
        onChange={(evolves) => saving.save({ evolves }).catch(() => {})}
      />
    </section>
  );
}

interface NumberSettingProps {
  name: Name;
  label: string;
  hint: string;
  most: number;
  value: Settings[Name];
  saving: Saving;
}

function NumberSetting({ name, label, hint, most, value, saving }: NumberSettingProps) {
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Saved once the reader leaves the field, so half a number never counts. */
  const save = () => {
    if (typed === null) return;
    const next = /^\d{1,2}$/.test(typed) ? Number(typed) : 0;
    if (next < 1 || next > most) return setError(`Enter a whole number from 1 to ${most}.`);
    if (next !== value) saving.save({ [name]: next }).catch(() => {});
    setTyped(null);
  };
  return (
    <SettingRow label={label} hint={hint} error={error}>
      {(control) => (
        <input
          {...control}
          className="number-entry"
          type="number"
          min={1}
          max={most}
          value={typed ?? value}
          onChange={(event) => {
            setTyped(event.target.value);
            setError(null);
          }}
          onBlur={save}
          onKeyDown={(event) => {
            if (event.key === "Enter") save();
          }}
        />
      )}
    </SettingRow>
  );
}
