"use client";

import { useState } from "react";
import { api, messageOf } from "@/ui/api";
import { Button, Field } from "@/ui/controls";
import { MOTIF_KEYS, type MotifKey, motifOf } from "../shared/motifs";
import type { PlanetDetails } from "../shared/planets";

interface InfluenceProps {
  planetId: string;
  own: MotifKey;
  onChosen: (next: PlanetDetails) => void;
}

/** One optional choice that leaves the reader's mark on a planet. */
export function Influence({ planetId, own, onChosen }: InfluenceProps) {
  const [motif, setMotif] = useState<MotifKey | "">("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!motif) {
      setError("Choose something first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onChosen(await api<PlanetDetails>("PUT", `/planets/${planetId}/influence`, { motif }));
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  return (
    <details className="card">
      <summary>
        <strong>What stayed with you?</strong> <span className="quiet">Optional</span>
      </summary>
      <form
        className="stack-tight"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void save();
        }}
      >
        <Field
          label="Something to add to this planet"
          hint="It’ll appear in the distance. You can only choose once."
          error={error}
        >
          {(control) => (
            <select
              {...control}
              value={motif}
              onChange={(event) => setMotif(event.target.value as MotifKey | "")}
            >
              <option value="">Choose one</option>
              {MOTIF_KEYS.filter((key) => key !== own).map((key) => (
                <option key={key} value={key}>
                  {motifOf(key).label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div>
          <Button type="submit" busy={busy}>
            Add it
          </Button>
        </div>
      </form>
    </details>
  );
}
