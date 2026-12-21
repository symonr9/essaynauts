"use client";

import { type FormEvent, type ReactNode, useId } from "react";
import { Button } from "./controls";
import { Icon } from "./icon";
import { useKept } from "./use-kept";

interface FilterBarProps {
  /** Names the form for assistive technology, such as "Find worlds". */
  label: string;
  /** Remembers whether the panel is open while this tab stays open. */
  keep: string;
  /** The search field, always in view. */
  search: ReactNode;
  /** Fields behind the Filters button. Leave out when a page has only a search. */
  children?: ReactNode;
  /** How many fields behind the button differ from their defaults. */
  active: number;
  onSubmit: () => void;
  /** Shown when anything is filtered. Resets every field, the search included. */
  onClear?: () => void;
  /** Controls that sit at the end of the row, such as a sort or view switch. */
  end?: ReactNode;
  submitLabel?: string;
}

/** Search in the row, everything else behind one Filters button. Every list page uses it. */
export function FilterBar(props: FilterBarProps) {
  const { label, keep, search, children, active, onSubmit, onClear, end, submitLabel = "Search" } = props;
  const id = useId();
  const [open, setOpen] = useKept(`${keep}:filters-open`, false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  return (
    <search className="filter-bar">
      <form aria-label={label} onSubmit={submit}>
        <div className="filter-row">
          <div className="filter-search">{search}</div>
          <Button type="submit" icon="search">
            {submitLabel}
          </Button>
          {children && (
            <button
              type="button"
              className="button"
              aria-expanded={open}
              aria-controls={`${id}-panel`}
              onClick={() => setOpen(!open)}
            >
              <Icon name="filter" />
              Filters
              {active > 0 && " "}
              {active > 0 && (
                <span className="filter-count">
                  {active}
                  <span className="visually-hidden"> on</span>
                </span>
              )}
            </button>
          )}
          {onClear && (
            <Button
              kind="quiet"
              onClick={(event) => {
                event.currentTarget.form?.querySelector<HTMLElement>("input, select")?.focus();
                onClear();
              }}
            >
              Clear filters
            </Button>
          )}
          {end && <div className="filter-end">{end}</div>}
        </div>
        {children && (
          <div id={`${id}-panel`} className="filter-panel" hidden={!open}>
            <div className="filters">{children}</div>
            <div className="row">
              <Button type="submit" kind="primary">
                Apply filters
              </Button>
            </div>
          </div>
        )}
      </form>
    </search>
  );
}
