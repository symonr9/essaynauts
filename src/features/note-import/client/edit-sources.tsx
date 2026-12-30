"use client";

import { useState } from "react";
import { messageOf } from "@/ui/api";
import { Button, Confirm, Dialog, Field, Message } from "@/ui/controls";
import { ActionMenu, type MenuItem } from "@/ui/menu";
import { rescueFocus } from "@/ui/rescue-focus";
import {
  fromType,
  isDated,
  nameFrom,
  type PastedSource,
  type SourceName,
  typeLabel,
  typeOf,
  TYPES,
} from "../shared/sources";
import { ChangeMenu, Pick, useSelection } from "@/ui/selection";

const count = (total: number) => `${total} ${total === 1 ? "source" : "sources"}`;
const linesOf = (text: string) => text.split("\n").filter((line) => line.trim());
export const lineCount = (total: number) => `${total} ${total === 1 ? "line" : "lines"}`;
export const nameOf = ({ title, show }: Pick<SourceName, "title" | "show">) => title || show || "Untitled";
/** What stands below the name of a source: who, which show, and what it is. */
export const about = (source: SourceName) =>
  [source.title && source.show, source.person, typeLabel(source)].filter(Boolean).join(" · ");

const focusSource = (id: string) =>
  rescueFocus(() => document.querySelector<HTMLElement>(`[data-source="${id}"] button`));

interface EditProps {
  sources: PastedSource[];
  /** What went wrong while the names were read. */
  problem: string | null;
  isEdited: boolean;
  onChange: (change: (now: PastedSource[]) => PastedSource[]) => void;
  onBack: () => void;
  /** They’re all from one source after all. */
  onOne: () => void;
  onSave: (sources: PastedSource[]) => Promise<void>;
}

/** Everything the paste was divided into. Nothing is sorted before the reader has seen this. */
export function EditSources({ sources, problem, isEdited, onChange, onBack, onOne, onSave }: EditProps) {
  const { chosen, ids, toggle, clear } = useSelection(sources);
  const [open, setOpen] = useState<{ id: string; what: "edit" | "divide" } | null>(null);
  const [showFor, setShowFor] = useState<ReadonlySet<string> | null>(null);
  const [show, setShow] = useState("");
  /** Where the reader goes once they agree to lose their changes. */
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const coming = sources.filter(({ isOut }) => !isOut);
  const edit = (ids: ReadonlySet<string>, change: Partial<PastedSource>) =>
    onChange((now) => now.map((one) => (ids.has(one.id) ? { ...one, ...change, isGuess: false } : one)));
  const leave = (go: () => void) => (isEdited ? setLeaving({ go }) : go());
  const join = (id: string) => {
    const before = sources[sources.findIndex((one) => one.id === id) - 1]!;
    onChange((now) =>
      now.flatMap((one, index) => {
        if (one.id === id) return [];
        const next = now[index + 1];
        if (next?.id !== id) return [one];
        return [
          {
            ...one,
            text: `${one.text}\n\n${next.text}`,
            isOut: one.isOut && next.isOut,
            unmarked: one.unmarked ?? next.unmarked,
          },
        ];
      }),
    );
    if (chosen.has(id)) toggle(id);
    focusSource(before.id);
  };
  const divide = (id: string, line: number) => {
    onChange((now) =>
      now.flatMap((one) => {
        if (one.id !== id) return [one];
        const lines = one.text.split("\n");
        const rest = lines.slice(line).join("\n");
        const next = { ...nameFrom(rest), medium: one.medium, kind: one.kind, show: one.show };
        return [
          { ...one, text: lines.slice(0, line).join("\n").trimEnd() },
          { ...next, id: crypto.randomUUID(), text: rest, isOut: one.isOut, unmarked: one.unmarked },
        ];
      }),
    );
    setOpen(null);
  };
  const all: MenuItem[] = [
    ...TYPES.map(({ value, label }) => ({ label, onSelect: () => edit(ids, fromType(value)) })),
    {
      label: "Set the podcast or series",
      divided: true,
      onSelect: () => {
        setShow("");
        setShowFor(ids);
      },
    },
    { label: "Leave out", divided: true, onSelect: () => edit(ids, { isOut: true }) },
    ...(sources.some((one) => one.isOut && ids.has(one.id))
      ? [{ label: "Put back", onSelect: () => edit(ids, { isOut: false }) }]
      : []),
  ];
  const save = async () => {
    if (!coming.length) return setError("You’ve left out every source. Put one back to continue.");
    const nameless = coming.find(({ medium, title, show: from }) => medium && !title.trim() && !from.trim());
    if (nameless) {
      document.querySelector<HTMLElement>(`[data-source="${nameless.id}"] button`)?.focus();
      return setError("Add a title for each source, or choose No source.");
    }
    setBusy(true);
    setError(null);
    try {
      await onSave(coming);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };
  const opened = sources.find(({ id }) => id === open?.id);
  return (
    <div className="stack">
      {problem && <Message tone="bad">{problem} You can type the names yourself.</Message>}
      <div className="import-lead">
        <p className="quiet">
          {sources.length === 1
            ? "It looks like your notes are all from one source. "
            : `It looks like your notes are from ${count(sources.length)}. `}
          Check the names and types before you sort. For a podcast, use the episode’s name as the title.
        </p>
        <div className="row">
          <Button icon="paste" iconOnly="Back to the text" onClick={() => leave(onBack)} />
          <Button kind="quiet" onClick={() => leave(onOne)}>
            They’re all from one source
          </Button>
        </div>
      </div>
      <ol className="panel import-list import-sources" role="list" aria-label="Your sources">
        {sources.map((source, index) => {
          const name = nameOf(source);
          const total = linesOf(source.text).length;
          return (
            <li
              key={source.id}
              className="row row-between import-source"
              data-out={source.isOut ? "" : undefined}
              data-source={source.id}
            >
              <label className="row">
                <Pick isChosen={chosen.has(source.id)} onToggle={(isRange) => toggle(source.id, isRange)} />
                <span>
                  <span className="visually-hidden">Select </span>
                  <strong>{name}</strong>
                  <span className="small quiet">
                    {" · "}
                    {[
                      about(source),
                      lineCount(total),
                      source.isGuess && "AI couldn’t name this one",
                      source.isOut && "Left out",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
              </label>
              <span className="row">
                <Button
                  icon="edit"
                  iconOnly={`Edit ${name}`}
                  data-tip="Edit"
                  onClick={() => setOpen({ id: source.id, what: "edit" })}
                />
                <ActionMenu
                  label={`Actions for ${name}`}
                  items={[
                    ...(index > 0
                      ? [{ label: "Merge with the one above", onSelect: () => join(source.id) }]
                      : []),
                    // Apart from the others, a numbered thought would no longer show what it is.
                    ...(total > 1 && !isDated(source.text)
                      ? [{ label: "Split", onSelect: () => setOpen({ id: source.id, what: "divide" }) }]
                      : []),
                    {
                      label: source.isOut ? "Put back" : "Leave out",
                      onSelect: () => edit(new Set([source.id]), { isOut: !source.isOut }),
                    },
                  ]}
                />
              </span>
            </li>
          );
        })}
      </ol>
      <div className="import-bar row" role="group" aria-label="Sources">
        <Button kind="primary" busy={busy} onClick={() => void save()}>
          Sort {count(coming.length)}
        </Button>
        <ChangeMenu total={chosen.size} items={all} onClear={clear} />
        {error && <Message tone="bad">{error}</Message>}
      </div>
      <Confirm
        title="Go back to your notes?"
        open={leaving !== null}
        action="Go back"
        onClose={() => setLeaving(null)}
        onConfirm={() => leaving?.go()}
      >
        <p>You’ll lose your changes to these sources. We’ll keep the text you pasted.</p>
      </Confirm>
      <Dialog
        title="Edit this source"
        open={opened !== undefined && open?.what === "edit"}
        onClose={() => setOpen(null)}
      >
        {opened && (
          <EditSource
            key={opened.id}
            source={opened}
            onSave={(change) => {
              edit(new Set([opened.id]), change);
              setError(null);
              setOpen(null);
            }}
          />
        )}
      </Dialog>
      <Dialog
        title="Where does the next source start?"
        open={opened !== undefined && open?.what === "divide"}
        onClose={() => setOpen(null)}
      >
        {opened && (
          <ol className="stack-tight import-lines" role="list">
            {opened.text.split("\n").map((line, index) =>
              index > 0 && line.trim() ? (
                <li key={index}>
                  <button type="button" onClick={() => divide(opened.id, index)}>
                    {line}
                  </button>
                </li>
              ) : null,
            )}
          </ol>
        )}
      </Dialog>
      <Dialog title="Which podcast or series?" open={showFor !== null} onClose={() => setShowFor(null)}>
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            edit(showFor!, { show: show.trim() });
            setShowFor(null);
          }}
        >
          <Field
            label="Podcast or series"
            hint={`For ${count(showFor?.size ?? 0)}. Leave blank if there isn’t one.`}
          >
            {(control) => (
              <input
                {...control}
                maxLength={300}
                value={show}
                onChange={(event) => setShow(event.target.value)}
              />
            )}
          </Field>
          <div>
            <Button type="submit" kind="primary">
              Save
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

function EditSource({ source, onSave }: { source: PastedSource; onSave: (change: SourceName) => void }) {
  const [value, setValue] = useState<SourceName>({
    title: source.title,
    person: source.person,
    show: source.show,
    medium: source.medium,
    kind: source.kind,
  });
  const line = (name: "title" | "person" | "show", label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      {(control) => (
        <input
          {...control}
          maxLength={300}
          value={value[name]}
          onChange={(event) => setValue({ ...value, [name]: event.target.value })}
        />
      )}
    </Field>
  );
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ ...value, title: value.title.trim(), person: value.person.trim(), show: value.show.trim() });
      }}
    >
      <Field label="Type">
        {(control) => (
          <select
            {...control}
            value={typeOf(value)}
            onChange={(event) => setValue({ ...value, ...fromType(event.target.value) })}
          >
            {TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      {line("title", "Title", value.medium === "talk" ? "Of the talk or the episode." : undefined)}
      {line("person", "Author, speaker or guest")}
      {(value.medium === "talk" || value.show) &&
        line("show", "Podcast or series (optional)", "This will be added to your library.")}
      <details>
        <summary>{lineCount(linesOf(source.text).length)}</summary>
        <p className="import-words import-peek">{source.text}</p>
      </details>
      <div>
        <Button type="submit" kind="primary">
          Save
        </Button>
      </div>
    </form>
  );
}
