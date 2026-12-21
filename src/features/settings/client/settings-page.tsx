"use client";

import { useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import { ExportWriting } from "@/features/connections/client/export-writing";
import { messageOf } from "@/ui/api";
import { Button, ChoiceGroup, Field, Message } from "@/ui/controls";
import { PageHeader } from "@/features/help/client/page-header";
import { effectiveMinimum, LOWEST_MINIMUM, type SettingsChange } from "../shared/settings";
import { useSettings } from "./settings-context";

type Layout = "sidebarStartsOpen" | "railCollapsed";
const LAYOUT: { key: Layout; label: string }[] = [
  { key: "sidebarStartsOpen", label: "Start new essays with the writing sidebar shown" },
  { key: "railCollapsed", label: "Show the navigation rail as icons only" },
];

export function SettingsPage() {
  const { settings, change } = useSettings();
  const [result, setResult] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [minimum, setMinimum] = useState(String(settings.completionMinimum));
  /** A layout choice shows at once and goes back if its save fails. */
  const [pending, setPending] = useState<Partial<Record<Layout, boolean>>>({});
  const entered = /^\d{1,6}$/.test(minimum) ? Number(minimum) : null;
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
      <PageHeader title="Settings" icon={iconFor("/settings")} help="settings" />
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
        <fieldset className="field">
          <legend>Layout</legend>
          <div className="grid">
            {LAYOUT.map(({ key, label }) => (
              <label key={key} className="choice">
                <input
                  type="checkbox"
                  checked={pending[key] ?? settings[key]}
                  onChange={(event) => {
                    const value = event.target.checked;
                    setPending((now) => ({ ...now, [key]: value }));
                    void save({ [key]: value }).finally(() =>
                      setPending((now) => ({ ...now, [key]: undefined })),
                    );
                  }}
                />
                <span>
                  <strong>{label}</strong>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </section>
      <section className="panel stack" aria-labelledby="completion">
        <h2 id="completion">Finishing an essay</h2>
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            if (entered !== null) void save({ completionMinimum: entered });
          }}
        >
          <Field
            label="Words needed to unlock Fauna or mark an essay complete"
            hint={`The lowest possible is ${LOWEST_MINIMUM}. Essays already complete stay complete.`}
            error={entered === null ? "Enter a whole number." : null}
          >
            {(control) => (
              <input
                {...control}
                inputMode="numeric"
                value={minimum}
                onChange={(event) => setMinimum(event.target.value)}
              />
            )}
          </Field>
          {entered !== null && entered < LOWEST_MINIMUM && (
            <p className="small">Essaynauts will use {effectiveMinimum(entered)} words.</p>
          )}
          <div>
            <Button type="submit">Save the minimum</Button>
          </div>
        </form>
      </section>
      {result && <Message tone={result.tone}>{result.text}</Message>}
      <ExportWriting />
    </>
  );
}
