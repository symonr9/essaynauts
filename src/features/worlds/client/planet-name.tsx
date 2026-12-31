"use client";

import { useRef, useState } from "react";
import { api, messageOf } from "@/ui/api";
import { Button } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { rescueFocus } from "@/ui/rescue-focus";
import type { Planet, PlanetDetails } from "../shared/planets";

interface PlanetNameProps {
  planet: Planet;
  onSaved: (next: PlanetDetails) => void;
  /** The name as the page shows it. */
  children: string;
}

/** A planet's name with a pencil. An empty name brings back its own. */
export function PlanetName({ planet, onSaved, children }: PlanetNameProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const around = useRef<HTMLSpanElement>(null);
  const isDirty = draft !== null && draft.trim() !== planet.nickname;
  useEntered({ dirty: isDirty, busy });
  const back = () => {
    setDraft(null);
    setError(null);
    rescueFocus(() => around.current?.querySelector<HTMLElement>("button"));
  };
  const save = async () => {
    if (!isDirty) return back();
    setBusy(true);
    setError(null);
    try {
      onSaved(await api<PlanetDetails>("PATCH", `/planets/${planet.id}`, { nickname: draft!.trim() }));
      back();
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="planet-name" ref={around}>
      {draft === null ? (
        <>
          <span className="planet-title">{children}</span>
          <Button
            kind="quiet"
            icon="edit"
            iconOnly="Rename"
            onClick={() => {
              setDraft(planet.nickname || planet.name);
              rescueFocus(() => around.current?.querySelector<HTMLElement>("input"));
            }}
          />
        </>
      ) : (
        <form
          className="planet-rename"
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!busy) void save();
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            // It ends the renaming and nothing around it.
            event.preventDefault();
            event.stopPropagation();
            back();
          }}
        >
          <input
            aria-label="Planet name"
            dir="auto"
            autoComplete="off"
            maxLength={80}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" kind="quiet" icon="check" iconOnly="Save name" busy={busy} />
          <Button kind="quiet" icon="close" iconOnly="Cancel" onClick={back} />
          {error && (
            <span role="alert" className="small field-error">
              {error}
            </span>
          )}
        </form>
      )}
    </span>
  );
}
