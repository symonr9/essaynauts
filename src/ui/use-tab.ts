"use client";

import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { leaveFor, useKept } from "./use-kept";

const nameTab = (tab: string) => window.history.replaceState(null, "", `?tab=${tab}`);

/**
 * The open tab of a page. It is part of the address, so a link can lead to a tab, and it is kept for the next visit.
 * The first tab is the default.
 */
export function useTab<T extends string>(key: string, tabs: readonly { value: T }[]): [T, (next: T) => void] {
  const wanted = useSearchParams().get("tab");
  const [kept, setKept] = useKept<T>(key, tabs[0]!.value);
  const named = tabs.find(({ value }) => value === wanted)?.value;
  const isDefault = kept === tabs[0]!.value;
  useEffect(() => {
    // A tab opened by its address is also the one to come back to.
    if (named) leaveFor(key, named);
    // Coming back to a page opens the tab left there. Naming it keeps it through a reload.
    if (!named && !isDefault) nameTab(kept);
  }, [key, named, isDefault, kept]);
  return [
    named ?? kept,
    (next) => {
      setKept(next);
      nameTab(next);
    },
  ];
}
