"use client";

import { useId, useRef, useState } from "react";
import { api, messageOf } from "@/ui/api";
import { Button, Confirm, Field } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { focusRow } from "@/ui/paged";
import { useKept } from "@/ui/use-kept";
import { useProblem } from "@/ui/use-problem";
import { useResource } from "@/ui/use-resource";
import { cleanTag, MAX_TAG, type Tag, type Tagged, tagKey } from "../shared/library";

export type TagList = { tags: (Tag & { uses: number })[] };

/** Several names with commas between them fit in the box. The app checks the length of each. */
const MAX_TYPED = 10 * MAX_TAG;

interface TagEditorProps {
  kind: Tagged;
  id: string;
  tags: Tag[];
  readOnly?: boolean;
  onChange?: (tags: Tag[]) => void;
  /** Shows a failure that arrives after this editor has closed. */
  onLate?: (text: string) => void;
}

/** Add and remove tags on one item. Each change saves at once. */
export function TagEditor({ kind, id, tags: initial, readOnly, onChange, onLate }: TagEditorProps) {
  const [tags, setTags] = useState(initial);
  // A name typed and not yet added is still there after the reader looks at something else.
  const [name, setName] = useKept(`tag-name:${kind}:${id}`, "");
  const [status, setStatus] = useState("");
  const [error, setError] = useProblem(onLate);
  const known = useResource<TagList>("/tags");
  const change = async (work: Promise<{ tags: Tag[] }>, done: string) => {
    setError(null);
    try {
      const next = (await work).tags;
      setTags(next);
      onChange?.(next);
      setStatus(done);
      return true;
    } catch (reason) {
      setError(messageOf(reason));
      return false;
    }
  };
  /** One after another. A name that fails stays in the box, with those after it. */
  const addAll = async (names: string[]) => {
    for (const [index, one] of names.entries())
      if (!(await change(api("POST", `/tagged/${kind}/${id}`, { name: one }), `Added ${one}.`)))
        return setName(names.slice(index).join(", "));
  };
  return (
    <section className="stack-tight" aria-label="Tags">
      <h2 className="small">Tags</h2>
      {tags.length > 0 ? (
        <ul className="row">
          {tags.map((tag) => (
            <li key={tag.id} className="badge">
              {tag.name}
              {!readOnly && (
                <button
                  type="button"
                  className="badge-remove"
                  aria-label={`Remove tag ${tag.name}`}
                  onClick={(event) => {
                    const input = event.currentTarget.closest("section")?.querySelector("input");
                    void change(
                      api("DELETE", `/tagged/${kind}/${id}/${tag.id}`),
                      `Removed ${tag.name}. It stays on your other items.`,
                    ).then((ok) => ok && input?.focus());
                  }}
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        readOnly && <p className="small quiet">No tags.</p>
      )}
      {!readOnly && (
        <form
          className="row line-end"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) return;
            // Clear it now, so a sidebar closed and opened before the reply does not offer the same tag again.
            setName("");
            void addAll(withTags([], name));
          }}
        >
          <Field label="Add a tag" hideLabel error={error}>
            {(control) => (
              <input
                {...control}
                data-tag-name=""
                placeholder="Add a tag"
                list={`tags-${id}`}
                value={name}
                maxLength={MAX_TYPED}
                autoComplete="off"
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          <datalist id={`tags-${id}`}>
            {known.data?.tags.map((tag) => (
              <option key={tag.id} value={tag.name} />
            ))}
          </datalist>
          <Button type="submit" icon="plus" iconOnly="Add tag" />
        </form>
      )}
      <p role="status" className="visually-hidden">
        {status}
      </p>
    </section>
  );
}

/** Add what was typed. Commas part several names, and one that is there already stays once. */
export function withTags(tags: string[], typed: string): string[] {
  const names = typed.split(",").map(cleanTag).filter(Boolean);
  return names.reduce(
    (all, name) => (all.some((tag) => tagKey(tag) === tagKey(name)) ? all : [...all, name]),
    tags,
  );
}

interface TagChipsProps {
  tags: string[];
  /** The name being typed. The form keeps it, so a name that was never added is not lost. */
  text: string;
  onText: (text: string) => void;
  onChange: (tags: string[], text?: string) => void;
}

/** Tags for something that is not saved yet, inside its form. */
export function TagChips({ tags, text, onText, onChange }: TagChipsProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const known = useResource<TagList>("/tags");
  const add = () => {
    if (text.trim()) onChange(withTags(tags, text), "");
    input.current?.focus();
  };
  return (
    <div className="stack-tight" role="group" aria-label="Tags">
      <div className="row line-end">
        <Field label="Tags">
          {(control) => (
            <input
              {...control}
              ref={input}
              list={id}
              placeholder="Add a tag"
              value={text}
              maxLength={MAX_TYPED}
              autoComplete="off"
              onChange={(event) => onText(event.target.value)}
              onKeyDown={(event) => {
                // Enter adds the tag. An empty box sends the form, as in every other field.
                if (event.key !== "Enter" || !text.trim() || event.nativeEvent.isComposing) return;
                // Together with Ctrl or Command it saves the form.
                if (event.ctrlKey || event.metaKey) return;
                event.preventDefault();
                add();
              }}
            />
          )}
        </Field>
        <datalist id={id}>
          {known.data?.tags.map((tag) => (
            <option key={tag.id} value={tag.name} />
          ))}
        </datalist>
        <Button icon="plus" iconOnly="Add tag" onClick={add} />
      </div>
      {tags.length > 0 && (
        <ul className="row" role="list">
          {tags.map((tag) => (
            <li key={tag} className="badge">
              {tag}
              <button
                type="button"
                className="badge-remove"
                aria-label={`Remove tag ${tag}`}
                onClick={() => {
                  onChange(tags.filter((other) => other !== tag));
                  input.current?.focus();
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Choose one tag to filter a list by. */
export function TagSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const known = useResource<TagList>("/tags");
  return (
    <Field label="Tag">
      {(control) => (
        <select {...control} value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">Any tag</option>
          {known.data?.tags.map((tag) => (
            <option key={tag.id} value={tag.id}>
              {tag.name}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** Rename or delete tags everywhere at once. */
export function TagManager() {
  const known = useResource<TagList>("/tags");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [removing, setRemoving] = useState<TagList["tags"][number] | null>(null);
  const list = useRef<HTMLUListElement>(null);
  // Each name is saved by itself, so only one that still differs would be lost.
  useEntered({
    dirty: () =>
      [...(list.current?.querySelectorAll("input") ?? [])].some(
        ({ value, defaultValue }) => cleanTag(value) !== defaultValue,
      ),
  });
  const run = async (work: Promise<unknown>, done: string) => {
    setError(null);
    try {
      await work;
      setStatus(done);
      await known.reload();
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  const tags = known.data?.tags ?? [];
  return (
    <div className="stack">
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      <p role="status" className="small quiet">
        {status ||
          (tags.length
            ? "Changes apply to every work, Note and essay with the tag."
            : "You have no tags yet.")}
      </p>
      <ul className="stack-tight focus-target" ref={list} tabIndex={-1} aria-label="Your tags">
        {tags.map((tag) => (
          <li key={tag.id} className="card">
            <form
              className="row row-end"
              onSubmit={(event) => {
                event.preventDefault();
                const name = String(new FormData(event.currentTarget).get("name"));
                void run(api("PATCH", `/tags/${tag.id}`, { name }), `Renamed to ${name.trim()}.`);
              }}
            >
              <Field label={`Name of ${tag.name}, used ${tag.uses} ${tag.uses === 1 ? "time" : "times"}`}>
                {(control) => (
                  <input
                    {...control}
                    name="name"
                    defaultValue={tag.name}
                    maxLength={60}
                    required
                    autoComplete="off"
                  />
                )}
              </Field>
              <Button type="submit" icon="check" iconOnly={`Rename ${tag.name}`} data-tip="Rename" />
              <Button
                icon="trash"
                iconOnly={`Delete tag ${tag.name}`}
                data-tip="Delete"
                onClick={() => setRemoving(tag)}
              />
            </form>
          </li>
        ))}
      </ul>
      <Confirm
        title="Delete tag"
        open={removing !== null}
        action="Delete tag"
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          const { id, name } = removing!;
          const position = tags.findIndex((tag) => tag.id === id);
          void run(api("DELETE", `/tags/${id}`), `Deleted ${name}. Everything it was on stays.`).then(() =>
            focusRow(list.current, position),
          );
        }}
      >
        <p>
          {removing?.name} is on {removing?.uses} {removing?.uses === 1 ? "item" : "items"}. Deleting the tag
          removes it from all of them. The works, Notes and essays stay. This cannot be undone.
        </p>
      </Confirm>
    </div>
  );
}
