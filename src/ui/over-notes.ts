"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";

let waiting: string | null = null;

/**
 * Leave a page of its own for the list of Notes, with this item in a window over it. A page for a new Note that was
 * saved has nothing to go back to, so the list takes its place.
 */
export function useOverNotes(): (path: string) => void {
  const router = useRouter();
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => void (isHere.current = false);
  }, []);
  return useCallback(
    (path) => {
      // The reader went Back while it was saved.
      if (!isHere.current) return;
      waiting = path;
      router.replace("/notes");
    },
    [router],
  );
}

/** Opens the item once the list is there. The shell does this, because the page that asked is gone by then. */
export function useWaitingItem(): void {
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    const next = waiting;
    waiting = null;
    if (next && path === "/notes") router.push(next);
  }, [path, router]);
}
