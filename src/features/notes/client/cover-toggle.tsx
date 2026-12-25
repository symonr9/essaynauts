"use client";

import { useRef, useState } from "react";
import { useSettings } from "@/features/settings/client/settings-context";
import { messageOf } from "@/ui/api";
import { Message } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import type { NoteKind } from "../shared/notes";

/** Show or hide the covers on this list. It changes the choices in Settings for the kinds the list holds. */
export function CoverToggle({ kind }: { kind: NoteKind | "" }) {
  const { settings, change } = useSettings();
  /** The press shows at once and goes back if its save fails. */
  const [pending, setPending] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Only the last press decides what shows. An earlier save can end after it. */
  const presses = useRef(0);
  const [quotes, others] = [!kind || kind === "quote", kind !== "quote"];
  const isOn = pending ?? ((quotes && settings.quoteCovers) || (others && settings.noteCovers));
  const toggle = async () => {
    const next = !isOn;
    const press = ++presses.current;
    setPending(next);
    setError(null);
    try {
      await change({ ...(quotes && { quoteCovers: next }), ...(others && { noteCovers: next }) });
    } catch (reason) {
      if (press === presses.current) setError(messageOf(reason));
    } finally {
      if (press === presses.current) setPending(null);
    }
  };
  return (
    <>
      <div className="switch">
        <button
          type="button"
          className="switch-button"
          aria-label="Show covers"
          data-tip="Show covers"
          aria-pressed={isOn}
          onClick={() => void toggle()}
        >
          <Icon name="image" />
        </button>
      </div>
      {error && <Message tone="bad">{error}</Message>}
    </>
  );
}
