"use client";

import { type ReactNode, useRef, useState } from "react";
import { Button } from "./controls";
import { ActionMenu, type MenuItem } from "./menu";
import { InPageTop } from "./page-top";
import { rescueFocus } from "./rescue-focus";

interface Row {
  id: string;
  /** Left out of a change for everything. */
  isOut?: boolean;
}

/** The rows a reader picked. Shift takes every row since the last one along. */
export function useSelection(rows: Row[]) {
  const [picked, setChosen] = useState<ReadonlySet<string>>(new Set());
  // A row that is gone or hidden by a filter is not changed unseen.
  const chosen = new Set(rows.flatMap(({ id }) => (picked.has(id) ? [id] : [])));
  const [last, setLast] = useState<string | null>(null);
  const toggle = (id: string, isRange = false) => {
    const next = new Set(chosen);
    const isOn = !chosen.has(id);
    const [from, to] = [rows.findIndex((row) => row.id === last), rows.findIndex((row) => row.id === id)];
    const range = isRange && from >= 0 ? rows.slice(Math.min(from, to), Math.max(from, to) + 1) : [rows[to]!];
    for (const row of range) next[isOn ? "add" : "delete"](row.id);
    setChosen(next);
    setLast(id);
  };
  // Without a choice, a change is for everything that is coming in. When nothing is, it is for all of them.
  const coming = rows.filter(({ isOut }) => !isOut);
  const ids = chosen.size ? chosen : new Set((coming.length ? coming : rows).map(({ id }) => id));
  const clear = () => {
    setChosen(new Set());
    setLast(null);
  };
  const choose = (ids: string[]) => setChosen(new Set(ids));
  return { chosen, ids, toggle, clear, choose };
}

/** Selecting in a list of saved things. It starts with a button, so the list stays plain until then. */
export function useListSelection(ids: string[], onSwitch: () => void) {
  const [isSelecting, setSelecting] = useState(false);
  const { chosen, toggle, clear, choose } = useSelection(ids.map((id) => ({ id })));
  // What left the list since is not selected any more.
  const here = ids.filter((id) => chosen.has(id));
  return {
    isSelecting,
    chosen: here,
    isChosen: (id: string) => chosen.has(id),
    toggle,
    clear,
    all: () => choose(ids),
    isAll: here.length === ids.length,
    isEmpty: ids.length === 0,
    start: () => {
      setSelecting(true);
      onSwitch();
    },
    stop: () => {
      onSwitch();
      clear();
      setSelecting(false);
    },
  };
}
export type ListSelection = ReturnType<typeof useListSelection>;

/** After a change that took the selected items out of the list, and the button that made it. */
export const focusBar = (around: HTMLElement | null) =>
  // A way back that arrived meanwhile comes first, so two changes in a row do not compete for focus.
  rescueFocus(
    () =>
      around?.querySelector<HTMLElement>("[data-undo]") ??
      around?.querySelector<HTMLElement>(".import-bar button"),
  );

/** The box on one item, in the place of its menu. */
export function PickItem({ id, name, selection }: { id: string; name: string; selection: ListSelection }) {
  return (
    <label className="pick-item">
      <Pick isChosen={selection.isChosen(id)} onToggle={(isRange) => selection.toggle(id, isRange)} />
      <span className="visually-hidden">Select {name}</span>
    </label>
  );
}

interface SelectableProps {
  selection: ListSelection;
  /** What the list holds, such as "Notes". */
  what: string;
  items: MenuItem[];
  /** What the last change did, shown where the reader made it. */
  result?: ReactNode;
  children: ReactNode;
}

/** A list with a button to start selecting, and a bar that stays in view while the reader selects. */
export function Selectable({ selection, what, items, result, children }: SelectableProps) {
  const around = useRef<HTMLDivElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const { isSelecting, chosen } = selection;
  return (
    <div
      ref={around}
      tabIndex={-1}
      className="stack selectable focus-target"
      data-selecting={isSelecting || undefined}
    >
      {!isSelecting && !selection.isEmpty && (
        <InPageTop slot="list">
          <Button
            ref={start}
            icon="task"
            iconOnly={`Select ${what}`}
            onClick={() => {
              selection.start();
              rescueFocus(() => around.current?.querySelector<HTMLElement>(".pick-item input"));
            }}
          />
        </InPageTop>
      )}
      {children}
      {isSelecting && (
        <div className="import-bar row" role="group" aria-label={`Selected ${what}`}>
          <span role="status">
            {chosen.length
              ? `${chosen.length} selected`
              : selection.isEmpty
                ? "Nothing here to select"
                : `Select ${what} to change`}
          </span>
          {chosen.length > 0 && (
            <ActionMenu label="Change them" text="Change them" kind="primary" icon="adjust" items={items} />
          )}
          {!selection.isEmpty && (
            <Button onClick={selection.isAll ? selection.clear : selection.all}>
              {selection.isAll ? "Select none" : "Select all on this page"}
            </Button>
          )}
          <Button
            onClick={() => {
              selection.stop();
              rescueFocus(() => start.current ?? around.current);
            }}
          >
            Done
          </Button>
          {result}
        </div>
      )}
    </div>
  );
}

interface PickProps {
  isChosen: boolean;
  onToggle: (isRange: boolean) => void;
}
export function Pick({ isChosen, onToggle }: PickProps) {
  return (
    <input
      type="checkbox"
      checked={isChosen}
      onChange={({ nativeEvent }) => onToggle((nativeEvent as MouseEvent).shiftKey)}
    />
  );
}

/** What can be done with the chosen rows at once, or with all of them. */
export function ChangeMenu({
  total,
  all = "Change all",
  items,
  onClear,
}: {
  total: number;
  /** What the menu says while nothing is chosen. */
  all?: string;
  items: MenuItem[];
  onClear: () => void;
}) {
  const text = total ? `Change ${total} selected` : all;
  return (
    <>
      <span role="status" className="visually-hidden">
        {total > 0 && `${total} selected`}
      </span>
      <ActionMenu label={text} text={text} items={items} />
      {total > 0 && (
        <Button
          onClick={() => {
            onClear();
            rescueFocus(() => document.querySelector<HTMLElement>(".import-bar button"));
          }}
        >
          Clear selection
        </Button>
      )}
    </>
  );
}
