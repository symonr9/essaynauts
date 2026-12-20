"use client";

import { type ReactNode, useRef, useState } from "react";
import { Button } from "./controls";
import { Loaded } from "./loaded";
import { rescueFocus } from "./rescue-focus";
import { type Resource, useResource } from "./use-resource";

interface PagedProps<T> {
  /** The list's address, with any filters. */
  path: string;
  what: string;
  children: (data: T, resource: Resource<T>) => ReactNode;
}

/** A list that loads one page at a time, with the same buttons and focus everywhere. */
export function Paged<T extends { next: string | number | null }>(props: PagedProps<T>) {
  // A new filter starts again at the first page.
  return <Pages key={props.path} {...props} />;
}

function Pages<T extends { next: string | number | null }>({ path, what, children }: PagedProps<T>) {
  const [trail, setTrail] = useState<(string | number)[]>([]);
  const after = trail.at(-1);
  const join = path.includes("?") ? "&" : "?";
  const resource = useResource<T>(
    after === undefined ? path : `${path}${join}after=${encodeURIComponent(after)}`,
  );
  const top = useRef<HTMLDivElement>(null);
  const go = (next: (string | number)[]) => {
    setTrail(next);
    top.current?.focus();
  };
  return (
    <div ref={top} tabIndex={-1} className="stack focus-target">
      <Loaded resource={resource} what={what}>
        {(data) => (
          <>
            {children(data, resource)}
            {(trail.length > 0 || data.next !== null) && (
              <nav className="row" aria-label={`Pages of ${what}`}>
                {trail.length > 0 && (
                  <Button icon="back" onClick={() => go(trail.slice(0, -1))}>
                    Previous page
                  </Button>
                )}
                {data.next !== null && (
                  <Button icon="next" onClick={() => go([...trail, data.next!])}>
                    Next page
                  </Button>
                )}
              </nav>
            )}
          </>
        )}
      </Loaded>
    </div>
  );
}

/** After an item leaves a list, put focus on the item that took its place. */
export function focusRow(list: HTMLElement | null, position: number): void {
  rescueFocus(() => {
    const rows = list?.querySelectorAll("li") ?? [];
    const row = rows[Math.min(position, rows.length - 1)];
    return row?.querySelector<HTMLElement>("a, button") ?? list;
  });
}
