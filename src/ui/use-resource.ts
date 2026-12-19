"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, messageOf } from "./api";

export interface Resource<T> {
  data: T | undefined;
  error: string | null;
  loading: boolean;
  reload: () => Promise<void>;
  set: (next: T) => void;
}

/** Load one resource. Earlier data stays visible while a newer request runs, and late replies are dropped. */
export function useResource<T>(path: string | null): Resource<T> {
  const [state, setState] = useState<{
    path: string | null;
    data?: T;
    error: string | null;
    loading: boolean;
  }>({
    path,
    error: null,
    loading: path !== null,
  });
  const request = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    request.current?.abort();
    if (path === null) return;
    const controller = new AbortController();
    request.current = controller;
    setState((current) => ({ ...current, path, loading: true, error: null }));
    try {
      const data = await api<T>("GET", path, undefined, controller.signal);
      if (!controller.signal.aborted) setState({ path, data, error: null, loading: false });
    } catch (error) {
      if (!controller.signal.aborted) {
        setState((current) => ({ ...current, path, error: messageOf(error), loading: false }));
      }
    }
  }, [path]);
  useEffect(() => {
    // Loading after mount is the point of this hook.
    void load();
    return () => request.current?.abort();
  }, [load]);
  const set = useCallback((data: T) => setState({ path, data, error: null, loading: false }), [path]);
  return { data: state.data, error: state.error, loading: state.loading, reload: load, set };
}
