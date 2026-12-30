"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, messageOf } from "./api";
import { onArrived, onChanged, showsArt } from "./changes";
import { afterPress } from "./press";

export interface Resource<T> {
  data: T | undefined;
  error: string | null;
  loading: boolean;
  reload: () => Promise<void>;
  set: (next: T) => void;
}

/** The last lists read, so going back to one shows it at once, where the reader left it. */
const lists = new Map<string, unknown>();
const MOST_LISTS = 20;
function keepList(path: string, data: unknown) {
  lists.delete(path);
  lists.set(path, data);
  if (lists.size > MOST_LISTS) lists.delete(lists.keys().next().value!);
}

/**
 * Load one resource. Earlier data stays visible while a newer request runs, and late replies are dropped. A reply that
 * arrives during a press shows once the press ends.
 * A list that is kept shows its last answer while it is read again. Forms never use this, because they start from what
 * they are given.
 * After a window changed something, the page under it reads again. Say still for what the reader is writing in.
 */
export function useResource<T>(path: string | null, { keep = false, still = false } = {}): Resource<T> {
  const [state, setState] = useState<{
    path: string | null;
    data?: T;
    error: string | null;
    loading: boolean;
  }>(() => ({
    path,
    data: keep && path !== null ? (lists.get(path) as T | undefined) : undefined,
    error: null,
    loading: path !== null,
  }));
  const request = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    request.current?.abort();
    if (path === null) return;
    const controller = new AbortController();
    request.current = controller;
    setState((current) => ({ ...current, path, loading: true, error: null }));
    try {
      const data = await api<T>("GET", path, undefined, controller.signal);
      await afterPress();
      if (controller.signal.aborted) return;
      if (keep) keepList(path, data);
      setState({ path, data, error: null, loading: false });
    } catch (error) {
      await afterPress();
      if (!controller.signal.aborted) {
        setState((current) => ({ ...current, path, error: messageOf(error), loading: false }));
      }
    }
  }, [path, keep]);
  useEffect(() => {
    // Loading after mount is the point of this hook.
    void load();
    return () => request.current?.abort();
  }, [load]);
  useEffect(() => {
    if (still) return;
    const again = () => void load();
    const stops = [onChanged(again), ...(path && showsArt(path) ? [onArrived(again)] : [])];
    return () => stops.forEach((stop) => stop());
  }, [load, path, still]);
  const set = useCallback(
    (data: T) => {
      // An answer that is under way is older than this.
      request.current?.abort();
      setState({ path, data, error: null, loading: false });
    },
    [path],
  );
  return { data: state.data, error: state.error, loading: state.loading, reload: load, set };
}
