"use client";

import { useState } from "react";
import { api, messageOf } from "@/ui/api";
import { Button, CancelButton, Confirm, Dialog, Field, Message } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { useCreate } from "@/ui/use-create";
import { useResource } from "@/ui/use-resource";
import { MAX_SECTIONS, type Outline, type Section, STARTERS } from "../shared/outlines";

/** What an essay begins with, or the hints beside it. */
export function OutlinePreview({ sections, label }: { sections: Section[]; label: string }) {
  return (
    <ol className="stack-tight outline-preview" aria-label={label}>
      {sections.map(({ text, hint }, index) => (
        <li key={index}>
          <strong dir="auto">{text}</strong>
          {hint && <span className="choice-hint small quiet">{hint}</span>}
        </li>
      ))}
    </ol>
  );
}

/** Choose a blank page or an outline, and see what it adds before starting. */
export function OutlineChoice({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const saved = useResource<{ outlines: Outline[] }>("/outlines");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const own = saved.data?.outlines ?? [];
  const mine = own.find((outline) => outline.id === value);
  const chosen = mine ?? STARTERS.find((outline) => outline.id === value);
  const remove = async ({ id }: Outline) => {
    setError(null);
    try {
      await api("DELETE", `/outlines/${id}`);
      onChange("");
      await saved.reload();
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  return (
    <>
      <Field
        label="Begin with"
        hint={chosen ? "Change or remove any heading once you start." : undefined}
        error={error ?? saved.error}
      >
        {(control) => (
          <select {...control} value={value} onChange={(event) => onChange(event.target.value)}>
            <option value="">A blank page</option>
            <optgroup label="Outlines">
              {STARTERS.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </optgroup>
            {own.length > 0 && (
              <optgroup label="Your outlines">
                {own.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        )}
      </Field>
      {chosen && <OutlinePreview sections={chosen.sections} label={`Headings in ${chosen.name}`} />}
      {mine && (
        <div>
          <Button kind="quiet" icon="trash" onClick={() => setDeleting(true)}>
            Delete this outline
          </Button>
          <Confirm
            title={`Delete “${mine.name}”?`}
            open={deleting}
            action="Delete outline"
            onClose={() => setDeleting(false)}
            onConfirm={() => void remove(mine)}
          >
            <p>Essays you began from it stay as they are.</p>
          </Confirm>
        </div>
      )}
    </>
  );
}

interface SaveProps {
  /** The headings to offer, read when the dialog opens. Null while it is closed. */
  sections: Section[] | null;
  title: string;
  onClose: () => void;
  onSaved: (name: string) => void;
}

/** Save an essay's headings to begin others from. */
export function SaveOutline({ sections, title, onClose, onSaved }: SaveProps) {
  return (
    <Dialog title="Save as an outline" open={sections !== null} onClose={onClose}>
      {sections && <SaveForm sections={sections} title={title} onClose={onClose} onSaved={onSaved} />}
    </Dialog>
  );
}

function SaveForm({ sections, title, onClose, onSaved }: SaveProps & { sections: Section[] }) {
  const create = useCreate();
  const [name, setName] = useState(title.slice(0, 100));
  const [left, setLeft] = useState<ReadonlySet<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEntered({ busy });
  if (!sections.length) {
    return (
      <>
        <p>This essay has no headings yet. Add some, then save its outline.</p>
        <div>
          <Button onClick={onClose}>Close</Button>
        </div>
      </>
    );
  }
  const chosen = sections.filter((_, index) => !left.has(index));
  const save = async () => {
    if (!chosen.length) return setError("Choose at least one heading.");
    if (chosen.length > MAX_SECTIONS) return setError(`Choose at most ${MAX_SECTIONS} headings.`);
    setBusy(true);
    setError(null);
    try {
      onSaved((await create<Outline>("/outlines", { name, sections: chosen })).name);
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void save();
      }}
    >
      <Field label="Name">
        {(control) => (
          <input
            {...control}
            required
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>
      <fieldset className="stack-tight">
        <legend>Headings to keep</legend>
        <p className="small quiet">Only these headings are saved. Your text, Quotes and links are not.</p>
        {sections.map(({ text }, index) => (
          <label key={index} className="choice">
            <input
              type="checkbox"
              checked={!left.has(index)}
              onChange={(event) => {
                const next = new Set(left);
                if (event.target.checked) next.delete(index);
                else next.add(index);
                setLeft(next);
                setError(null);
              }}
            />
            <span dir="auto">{text}</span>
          </label>
        ))}
      </fieldset>
      {error && <Message tone="bad">{error}</Message>}
      <div className="row">
        <Button type="submit" kind="primary" busy={busy}>
          Save outline
        </Button>
        <CancelButton />
      </div>
    </form>
  );
}
