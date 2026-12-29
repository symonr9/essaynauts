"use client";

import { Field } from "@/ui/controls";
import { factFields, type Medium } from "../shared/media";

interface FactFieldsProps {
  medium: Medium;
  value: Record<string, string>;
  onChange: (change: Record<string, string>) => void;
  /** Only the ones that say what the work is, or only the others. Without this, all of them. */
  only?: "main" | "more";
}

/** The details only this medium has. A book has none here, because its editions hold them. */
export function FactFields({ medium, value, onChange, only }: FactFieldsProps) {
  const fields = factFields(medium).filter(({ isMain }) => !only || (only === "main") === Boolean(isMain));
  return fields.map(({ name, label, hint, most, options, isDate }) => (
    <Field key={name} label={label} hint={hint}>
      {(control) =>
        options ? (
          <select
            {...control}
            value={value[name] ?? ""}
            onChange={(event) => onChange({ [name]: event.target.value })}
          >
            <option value="">Not recorded</option>
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        ) : (
          <input
            {...control}
            type={isDate ? "date" : "text"}
            maxLength={most === undefined ? 500 : String(most).length}
            inputMode={most === undefined ? undefined : "numeric"}
            pattern={most === undefined ? undefined : "[0-9]*"}
            title={most === undefined ? undefined : "Use numbers only."}
            autoComplete="off"
            value={value[name] ?? ""}
            onChange={(event) => onChange({ [name]: event.target.value })}
          />
        )
      }
    </Field>
  ));
}
