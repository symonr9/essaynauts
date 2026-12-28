"use client";

import { Button } from "./controls";
import { Icon, type IconName } from "./icon";
import { ActionMenu } from "./menu";

export interface SwitchOption<Value extends string> {
  value: Value;
  /** The button's accessible name and tooltip, such as "Grid" or "Newest first". */
  label: string;
  icon: IconName;
}

interface IconSwitchProps<Value extends string> {
  /** Names the group, such as "View" or "Sort". It is also shown as a small caption. */
  label: string;
  value: Value;
  options: readonly SwitchOption<Value>[];
  onChange: (value: Value) => void;
}

export type Direction = "asc" | "desc";
/** What each direction means for a kind of value, lowest first. */
const WORDS = {
  date: { asc: "Oldest first", desc: "Newest first" },
  name: { asc: "A to Z", desc: "Z to A" },
  score: { asc: "Lowest first", desc: "Highest first" },
} satisfies Record<string, Record<Direction, string>>;

export interface SortOption<Value extends string> extends SwitchOption<Value> {
  /** What is compared. Names start at A, dates at the newest and scores at the highest. */
  by: keyof typeof WORDS;
}

interface SortMenuProps<Value extends string> {
  value: Value;
  dir: Direction;
  options: readonly SortOption<Value>[];
  onChange: (value: Value, dir: Direction) => void;
}

/** The order of a list in words, with a button that turns it around. */
export function SortMenu<Value extends string>({ value, dir, options, onChange }: SortMenuProps<Value>) {
  const chosen = options.find((option) => option.value === value) ?? options[0]!;
  return (
    <div className="sort" role="group" aria-label="Sort">
      <span className="switch-caption small quiet" aria-hidden="true">
        Sort
      </span>
      <ActionMenu
        choice
        label="Sort"
        text={chosen.label}
        items={options.map((option) => ({
          label: option.label,
          icon: option.icon,
          checked: option.value === value,
          onSelect: () => {
            if (option.value !== value) onChange(option.value, option.by === "name" ? "asc" : "desc");
          },
        }))}
      />
      <Button
        kind="quiet"
        icon={dir === "asc" ? "up" : "down"}
        iconOnly={`${WORDS[chosen.by][dir]}. Reverse the order`}
        // The words change with the press, so the tooltip comes back to say the new direction.
        data-tip-live=""
        onClick={() => onChange(value, dir === "asc" ? "desc" : "asc")}
      />
    </div>
  );
}

/** A row of icon buttons where one is pressed. Used for views and kinds. */
export function IconSwitch<Value extends string>(props: IconSwitchProps<Value>) {
  const { label, value, options, onChange } = props;
  return (
    <div className="switch-field">
      <span className="switch-caption small quiet" aria-hidden="true">
        {label}
      </span>
      <div className="switch" role="group" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className="switch-button"
            aria-label={option.label}
            data-tip={option.label}
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
          >
            <Icon name={option.icon} />
          </button>
        ))}
      </div>
    </div>
  );
}
