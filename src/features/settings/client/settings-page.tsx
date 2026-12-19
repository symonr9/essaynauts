"use client";

import { useState } from "react";
import { messageOf } from "@/ui/api";
import { ChoiceGroup, Message } from "@/ui/controls";
import type { SettingsChange } from "../shared/settings";
import { useSettings } from "./settings-context";

export function SettingsPage() {
  const { settings, change } = useSettings();
  const [result, setResult] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const save = async (next: SettingsChange) => {
    setResult(null);
    try {
      await change(next);
      setResult({ tone: "good", text: "Saved on this device." });
    } catch (error) {
      setResult({ tone: "bad", text: messageOf(error) });
    }
  };
  return (
    <>
      <h1>Settings</h1>
      <section className="panel stack" aria-labelledby="appearance">
        <h2 id="appearance">Appearance</h2>
        <ChoiceGroup
          legend="Theme"
          name="theme"
          value={settings.theme}
          onChange={(theme) => void save({ theme })}
          options={[
            { value: "night", label: "Night", hint: "Dark pages with lavender accents." },
            { value: "day", label: "Day", hint: "Pale pages with violet accents." },
          ]}
        />
        <ChoiceGroup
          legend="Movement"
          name="motion"
          value={settings.motion}
          onChange={(motion) => void save({ motion })}
          options={[
            { value: "system", label: "Follow this device", hint: "Uses your reduced motion setting." },
            { value: "reduced", label: "Reduced", hint: "Shows the final state of every change." },
            { value: "paused", label: "Paused", hint: "Stops ongoing decoration." },
          ]}
        />
        {result && <Message tone={result.tone}>{result.text}</Message>}
      </section>
    </>
  );
}
