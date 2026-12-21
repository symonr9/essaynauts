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

/** A row of icon buttons where one is pressed. Used for views, sort orders and kinds. */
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
