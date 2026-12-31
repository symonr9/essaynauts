"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { api, messageOf } from "./api";
import { onArrived, onChanged, showsArt } from "./changes";
import { Button, Message } from "./controls";
import { afterPress } from "./press";
import { rescueFocus, SLOW_LIST } from "./rescue-focus";

interface Page {
  next: string | null;
}
export interface More<T extends Page> {
  /** What has been read so far, in order. Undefined until the first answer. */
  pages: T[] | undefined;
  hasMore: boolean;
  error: string | null;
  busy: boolean;
  more: () => void;
  reload: () => Promise<void>;
}

/** A list that is read again keeps each part that says the same, so only what changed is drawn again. */
function keepSame<V>(old: unknown, next: V): V {
  if (Object.is(old, next)) return next;
  if (typeof old !== "object" || typeof next !== "object" || !old || !next) return next;
  if (Array.isArray(old) !== Array.isArray(next)) return next;
  // An item keeps its parts when it moves to another place in the list.
  const places = Array.isArray(old)
    ? new Map(old.map((one) => [(one as { id?: unknown } | null)?.id, one]))
    : null;
  const before = old as Record<string, unknown>;
  const parts = next as Record<string, unknown>;
  let isSame = Object.keys(before).length === Object.keys(parts).length;
  for (const key of Object.keys(parts)) {
    const id = places && (parts[key] as { id?: unknown } | null)?.id;
    parts[key] = keepSame(id ? places.get(id) : before[key], parts[key]);
    isSame &&= Object.is(parts[key], before[key]);
  }
  return isSame ? (old as V) : next;
}

/** The last few lists with every page that was read, so Back finds the reader's place. */
const lists = new Map<string, Page[]>();
const MOST_LISTS = 6;
function keepPages(path: string, pages: Page[]) {
  lists.delete(path);
  lists.set(path, pages);
  if (lists.size > MOST_LISTS) lists.delete(lists.keys().next().value!);
}

/**
 * A list that grows as the reader scrolls. The path must not change; give the component a key, so another search is
 * another list. A list that is kept shows what was read before while it is read again.
 */
export function useMore<T extends Page>(path: string, { keep = false } = {}): More<T> {
  const [pages, setPages] = useState<T[] | undefined>(() =>
    keep ? (lists.get(path) as T[] | undefined) : undefined,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const request = useRef<AbortController | null>(null);
  const shown = useRef(pages);
  const read = useCallback(
    async (from: T[], until: number) => {
      request.current?.abort();
      const { signal } = (request.current = new AbortController());
      setBusy(true);
      setError(null);
      const join = path.includes("?") ? "&" : "?";
      const found = [...from];
      try {
        do {
          const after = found.at(-1)?.next;
          found.push(
            await api<T>(
              "GET",
              after ? `${path}${join}after=${encodeURIComponent(after)}` : path,
              undefined,
              signal,
            ),
          );
        } while (found.length < until && found.at(-1)!.next !== null);
        await afterPress();
        if (signal.aborted) return;
        found.forEach((page, at) => (found[at] = keepSame(shown.current?.[at], page)));
        shown.current = found;
        if (keep) keepPages(path, found);
        setPages(found);
      } catch (reason) {
        if (!signal.aborted) setError(messageOf(reason));
      }
      if (!signal.aborted) setBusy(false);
    },
    [path, keep],
  );
  /** Every page is read again, because an item can move from one to another. */
  const reload = useCallback(() => read([], shown.current?.length ?? 1), [read]);
  const more = useCallback(() => {
    const last = shown.current?.at(-1);
    if (last?.next) void read(shown.current!, shown.current!.length + 1);
  }, [read]);
  useEffect(() => {
    void reload();
    return () => request.current?.abort();
  }, [reload]);
  useEffect(() => {
    const again = () => void reload();
    const stops = [onChanged(again), ...(showsArt(path) ? [onArrived(again)] : [])];
    return () => stops.forEach((stop) => stop());
  }, [reload, path]);
  return { pages, error, busy, more, reload, hasMore: pages?.at(-1)?.next != null };
}

/** The end of such a list. It reads on when the reader comes near, and has a button for when that does not happen. */
export function MoreHere<T extends Page>({
  list,
  what,
  onlyOnPress,
}: {
  list: More<T>;
  what: string;
  /**
   * A list with links in every line must not grow under someone who tabs through it. This is what takes focus when
   * the button leaves at the end.
   */
  onlyOnPress?: () => HTMLElement | null;
}): ReactNode {
  const end = useRef<HTMLDivElement>(null);
  const { more, busy, error, hasMore } = list;
  const isManual = onlyOnPress !== undefined;
  useEffect(() => {
    const element = end.current;
    // After a problem the reader decides.
    if (!element || busy || error || !hasMore || isManual) return;
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && more(), {
      root: element.closest(".pick-scroll"),
      rootMargin: "600px",
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [busy, error, hasMore, more, isManual]);
  if (error) {
    return (
      <Message tone="bad">
        <p>{error}</p>
        <div>
          <Button onClick={() => (hasMore ? more() : void list.reload())}>Try again</Button>
        </div>
      </Message>
    );
  }
  if (!list.pages) {
    return (
      <p className="quiet" role="status">
        Loading {what}…
      </p>
    );
  }
  return (
    hasMore && (
      <div ref={end} className="row">
        <Button
          busy={busy}
          onClick={() => {
            more();
            if (onlyOnPress) rescueFocus(onlyOnPress, SLOW_LIST);
          }}
        >
          Show more {what}
        </Button>
      </div>
    )
  );
}
