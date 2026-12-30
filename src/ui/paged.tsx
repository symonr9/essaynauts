"use client";

import { Fragment, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { Button } from "./controls";
import { Loaded } from "./loaded";
import { InPageTop } from "./page-top";
import { rescueFocus } from "./rescue-focus";
import { useKept } from "./use-kept";
import { type Resource, useResource } from "./use-resource";

interface ListPage {
  next: string | number | null;
  /** How many items match in all. */
  total?: number;
}

interface PagedProps<T> {
  /** The list's address, with any filters. */
  path: string;
  what: string;
  /** One of them, where taking the s away does not say it. */
  one?: string;
  /** The page's own list, so its count stands beside the search. */
  main?: boolean;
  /** Put the count into a line of the page's own. */
  line?: (count: ReactNode) => ReactNode;
  /** "first" shows the first page again, where new items appear. */
  children: (data: T, resource: Resource<T>, first: () => Promise<void>) => ReactNode;
}

/** A list that loads one page at a time, with the same buttons and focus everywhere. */
export function Paged<T extends ListPage>(props: PagedProps<T>) {
  const [total, setTotal] = useState<number | undefined>();
  const { path, what, main, line, one = what.replace(/s(?= |$)/, "") } = props;
  const count = (
    <p role="status" className="small quiet list-count">
      {total !== undefined && `${total} ${total === 1 ? one : what}`}
    </p>
  );
  return (
    <>
      {main ? <InPageTop slot="list">{count}</InPageTop> : line ? line(count) : count}
      {/* A new filter starts again at the first page. */}
      <Pages key={path} {...props} onTotal={setTotal} />
    </>
  );
}

interface PagesProps<T> extends PagedProps<T> {
  onTotal: (total: number | undefined) => void;
}

function Pages<T extends ListPage>({ path, what, children, onTotal }: PagesProps<T>) {
  const [trail, setTrail] = useKept<(string | number)[]>(`pages:${path}`, []);
  const after = trail.at(-1);
  const join = path.includes("?") ? "&" : "?";
  const resource = useResource<T>(
    after === undefined ? path : `${path}${join}after=${encodeURIComponent(after)}`,
    { keep: true },
  );
  const total = resource.data?.total;
  // Before the browser draws, so the count and its list appear together and nothing moves under a press.
  useLayoutEffect(() => {
    if (total !== undefined) onTotal(total);
    // Beside a problem, an older count would be wrong.
    else if (resource.error) onTotal(undefined);
  }, [total, resource.error, onTotal]);
  const top = useRef<HTMLDivElement>(null);
  const first = async () => (trail.length ? setTrail([]) : resource.reload());
  const go = (next: (string | number)[]) => {
    setTrail(next);
    top.current?.focus();
  };
  return (
    <div ref={top} tabIndex={-1} className="stack focus-target">
      <Loaded resource={resource} what={what}>
        {(data) => (
          <>
            {/* What a page holds, such as a selection, ends with it. */}
            <Fragment key={after ?? ""}>{children(data, resource, first)}</Fragment>
            {(trail.length > 0 || data.next !== null) && (
              <nav className="row" aria-label={`Pages of ${what}`}>
                {trail.length > 0 && (
                  <Button icon="back" onClick={() => go(trail.slice(0, -1))}>
                    Previous page
                  </Button>
                )}
                {data.next !== null && (
                  <Button icon="next" busy={resource.loading} onClick={() => go([...trail, data.next!])}>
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
export function focusRow(list: HTMLElement | null, position: number, frames?: number): void {
  rescueFocus(() => {
    const rows = list?.querySelectorAll("li") ?? [];
    const row = rows[Math.min(position, rows.length - 1)];
    return row?.querySelector<HTMLElement>("a, button") ?? list;
  }, frames);
}
