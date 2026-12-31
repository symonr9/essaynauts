"use client";

import { type ReactNode, useId } from "react";

interface RowProps {
  /** Lets a link lead to this setting. */
  id?: string;
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: (control: { id: string; "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode;
}

/** One setting: what it does on one side and its control on the other. They stack where there is no room. */
export function SettingRow({ label, hint, error, children, id: given }: RowProps) {
  const own = useId();
  const id = given ?? own;
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="setting">
      <div className="setting-words">
        <label htmlFor={id}>{label}</label>
        {hint && (
          <p id={`${id}-hint`} className="small quiet">
            {hint}
          </p>
        )}
        {error && (
          <p id={`${id}-error`} className="setting-error small" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="field setting-control">
        {children({ id, "aria-describedby": described, "aria-invalid": error ? true : undefined })}
      </div>
    </div>
  );
}

interface SwitchRowProps {
  label: string;
  hint?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

/** A setting that is on or off. */
export function SwitchRow({ label, hint, checked, disabled, onChange }: SwitchRowProps) {
  return (
    <SettingRow label={label} hint={hint}>
      {(control) => (
        <input
          {...control}
          type="checkbox"
          role="switch"
          className="toggle"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
      )}
    </SettingRow>
  );
}

/** A quiet heading with a word for whether it is on. */
export function StateHeading({ id, title, state }: { id: string; title: string; state: string }) {
  return (
    <div className="row">
      <h3 id={id} tabIndex={-1}>
        {title}
      </h3>
      <span className="badge" role="status">
        {state}
      </span>
    </div>
  );
}

/** Rarely needed settings, closed until the reader opens them. It says when something inside was changed. */
export function Advanced({ isChanged, children }: { isChanged: boolean; children: ReactNode }) {
  return (
    <details className="advanced">
      <summary>
        <strong>Advanced</strong>
        {isChanged && <span className="badge">Changed</span>}
      </summary>
      <div className="stack">{children}</div>
    </details>
  );
}
