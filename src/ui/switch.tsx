"use client";

import { Icon, type IconName } from "./icon";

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
  /** Hide the caption when the page already names the group. */
  hideLabel?: boolean;
}

export type Direction = "asc" | "desc";
export interface SortOption<Value extends string> extends SwitchOption<Value> {
  /** The direction a first press gives, such as newest first for a date. */
  first: Direction;
}

interface SortSwitchProps<Value extends string> {
  value: Value;
  dir: Direction;
  options: readonly SortOption<Value>[];
  onChange: (value: Value, dir: Direction) => void;
}

const SPOKEN: Record<Direction, string> = { asc: "ascending", desc: "descending" };

/** Sort orders as icon buttons. Pressing the chosen one again turns it around, and its arrow shows which way it runs. */
export function SortSwitch<Value extends string>({ value, dir, options, onChange }: SortSwitchProps<Value>) {
  return (
    <div className="switch-field">
      <span className="switch-caption small quiet" aria-hidden="true">
        Sort
      </span>
      <div className="switch" role="group" aria-label="Sort">
        {options.map((option) => {
          const chosen = option.value === value;
          const shown = chosen ? dir : option.first;
          return (
            <button
              key={option.value}
              type="button"
              className="switch-button"
              aria-label={`${option.label}, ${SPOKEN[shown]}`}
              data-tip={`${option.label} ${shown.toUpperCase()}`}
              // The words change with the press, so the tooltip comes back to say the new direction.
              data-tip-live=""
              aria-pressed={chosen}
              onClick={() => onChange(option.value, chosen ? (dir === "asc" ? "desc" : "asc") : option.first)}
            >
              <Icon name={option.icon} />
              {chosen && <Icon name={dir === "asc" ? "up" : "down"} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A row of icon buttons where one is pressed. Used for views and kinds. */
export function IconSwitch<Value extends string>(props: IconSwitchProps<Value>) {
  const { label, value, options, onChange, hideLabel } = props;
  return (
    <div className="switch-field">
      {!hideLabel && (
        <span className="switch-caption small quiet" aria-hidden="true">
          {label}
        </span>
      )}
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
