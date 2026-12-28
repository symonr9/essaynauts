"use client";

import { useEffect, useState } from "react";
import { useIsCovered, usePageSearch } from "./page-address";
import { leaveFor, useKept } from "./use-kept";

const nameTab = (tab: string) => window.history.replaceState(null, "", `?tab=${tab}`);

/**
 * The open tab of a page. It is part of the address, so a link can lead to a tab, and it is kept for the next visit.
 * The first tab is the default.
 */
export function useTab<T extends string>(key: string, tabs: readonly { value: T }[]): [T, (next: T) => void] {
  const wanted = usePageSearch().get("tab");
  const [kept, setKept] = useKept<T>(key, tabs[0]!.value);
  const named = tabs.find(({ value }) => value === wanted)?.value;
  const isCovered = useIsCovered();
  // The router says that the address changed a moment later. Until then, also under a window that opens first, the
  // reader's choice counts.
  const [chosen, setChosen] = useState<{ tab: T; over: string | null } | null>(null);
  if (chosen && chosen.over !== wanted) setChosen(null);
  const open = chosen?.tab ?? named;
  const isDefault = kept === tabs[0]!.value;
  useEffect(() => {
    // A tab opened by its address is also the one to come back to.
    if (open) leaveFor(key, open);
    // Coming back to a page opens the tab left there. Naming it keeps it through a reload.
    if (!open && !isDefault && !isCovered) nameTab(kept);
  }, [key, open, isDefault, kept, isCovered]);
  return [
    open ?? kept,
    (next) => {
      setKept(next);
      setChosen({ tab: next, over: wanted });
      nameTab(next);
    },
  ];
}
