import { useState } from "react";
import { Button } from "@/ui/controls";
import { ActionMenu, type MenuItem } from "@/ui/menu";
import { rescueFocus } from "@/ui/rescue-focus";

interface Row {
  id: string;
  isOut: boolean;
}

/** The rows a reader picked. Shift takes every row since the last one along. */
export function useSelection(rows: Row[]) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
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
  return { chosen, ids, toggle, clear };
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
  items,
  onClear,
}: {
  total: number;
  items: MenuItem[];
  onClear: () => void;
}) {
  const text = total ? `Change ${total} selected` : "Change all";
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
