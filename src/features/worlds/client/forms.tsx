"use client";

import { useState } from "react";
import { shownDay } from "@/features/library/shared/dates";
import { api, messageOf } from "@/ui/api";
import { Button } from "@/ui/controls";
import { MOST_FORMS } from "../shared/menagerie/forms";
import type { SpecimenPage } from "../shared/worlds";
import { Portrait } from "./art";
import { worldChanged } from "./design-line";

function useChange(id: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = async (what: "form" | "hold", body: object) => {
    setBusy(true);
    setError(null);
    try {
      await api("PUT", `/journal/${id}/${what}`, body);
      worldChanged();
      return true;
    } catch (reason) {
      setError(messageOf(reason));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const problem = error && (
    <span role="alert" className="small field-error">
      {error}
    </span>
  );
  return { busy, change, problem };
}

/** Keeps a creature as it is. It is only offered while it could still change. */
export function HoldButton({ specimen }: { specimen: SpecimenPage }) {
  const { id, kind, form, forms, isHeld, isForming } = specimen;
  const { busy, change, problem } = useChange(id);
  // What was pressed shows until the entry is read again, so a second press undoes the first.
  const [pressed, setPressed] = useState<{ held: boolean; of: SpecimenPage } | null>(null);
  const held = pressed?.of === specimen ? pressed.held : isHeld;
  const isLatest = form === Math.max(1, forms.length);
  if (kind !== "fauna" || isForming || !isLatest || form >= MOST_FORMS) return null;
  return (
    <>
      <Button
        kind="quiet"
        icon="lock"
        iconOnly="Hold evolution"
        aria-pressed={held}
        busy={busy}
        onClick={() => {
          void change("hold", { held: !held }).then(
            (isDone) => isDone && setPressed({ held: !held, of: specimen }),
          );
        }}
      />
      {problem}
    </>
  );
}

/** Every form of a creature that has evolved. Any of them can be shown again. */
export function Forms({ specimen: { id, forms, form, isHeld } }: { specimen: SpecimenPage }) {
  const { busy, change, problem } = useChange(id);
  if (forms.length < 2) return null;
  return (
    <section className="stack-tight" aria-labelledby={`${id}-forms`}>
      <h2 id={`${id}-forms`}>Forms</h2>
      <ol className="forms">
        {forms.map(({ number, name, at, recipe, why }) => (
          <li key={number}>
            <button
              type="button"
              className="form-choice"
              aria-pressed={number === form}
              aria-disabled={busy}
              aria-describedby={`${id}-form-${number}`}
              onClick={() => {
                if (!busy && number !== form) void change("form", { form: number });
              }}
            >
              <span className="sky">
                <Portrait specimen={{ recipe }} size="medium" />
              </span>
              <span className="serif">{name}</span>
            </button>
            <p id={`${id}-form-${number}`} className="small quiet">
              {number === 1 ? "Found" : why}
              <span className="form-day"> {shownDay(at)}</span>
            </p>
          </li>
        ))}
      </ol>
      <p className="small quiet">
        {form < forms.length
          ? "It won’t evolve while it shows an earlier form."
          : isHeld && form < MOST_FORMS
            ? "It’s held as it is. Turn off Hold evolution to let it change again."
            : "Choose an earlier form to go back to it."}
      </p>
      {problem}
    </section>
  );
}
