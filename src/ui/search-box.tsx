"use client";

import { useId } from "react";
import { Icon } from "./icon";

interface SearchBoxProps {
  /** Says what is searched, such as "Search titles". It is the accessible name and the tooltip. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Shown inside the empty box. */
  placeholder?: string;
  maxLength?: number;
  /** What the button does, when it is not a search. */
  action?: string;
  error?: string | null;
  /** Fill the row, for a page or dialog that is about searching. */
  wide?: boolean;
  /** Take focus when the dialog around it opens. */
  first?: boolean;
}

/** One compact search box with its button inside. The form around it decides what a search does. */
export function SearchBox(props: SearchBoxProps) {
  const {
    label,
    value,
    onChange,
    placeholder = "Search",
    maxLength = 200,
    action = "Search",
    error,
    wide,
    first,
  } = props;
  const id = useId();
  return (
    <div className="search-field" data-wide={wide ? "" : undefined}>
      <div className="search-box" data-tip={label}>
        <input
          type="search"
          aria-label={label}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? id : undefined}
          placeholder={placeholder}
          maxLength={maxLength}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          data-autofocus={first ? "" : undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button type="submit" aria-label={action} data-tip={action}>
          <Icon name="search" />
        </button>
      </div>
      {error && (
        <p id={id} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
