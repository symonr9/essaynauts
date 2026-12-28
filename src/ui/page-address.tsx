"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { createContext, type ReactNode, useContext, useMemo, useState } from "react";

export interface Address {
  path: string;
  search: string;
}
interface KeptAddress extends Address {
  isCovered: boolean;
}
const Kept = createContext<KeptAddress | null>(null);

/** Where an entry in the browser's history holds the address of the page under its window. */
export const UNDER = "essaynautsUnder";

function underEntry(): Address | null {
  if (typeof window === "undefined") return null;
  const under = (window.history.state as Record<string, unknown> | null)?.[UNDER] as Address | undefined;
  return typeof under?.path === "string" && typeof under.search === "string" ? under : null;
}

/**
 * While a window is open the address is the window's. The page under it keeps its own, with its tab and filters. Back
 * can lead from another page straight to a window, and then the entry says what was under it.
 */
export function PageAddress({ isCovered, children }: { isCovered: boolean; children: ReactNode }) {
  const path = usePathname();
  const search = useSearchParams().toString();
  const [own, setOwn] = useState<Address>({ path, search });
  const under = isCovered ? underEntry() : null;
  // The entry may be older than the page, whose tab or filters changed before Forward opened the window again.
  const next = !isCovered ? { path, search } : under && under.path !== own.path ? under : own;
  if (own.path !== next.path || own.search !== next.search) setOwn(next);
  const value = useMemo(() => ({ path: own.path, search: own.search, isCovered }), [own, isCovered]);
  return <Kept value={value}>{children}</Kept>;
}

/** A window is open over the page this is on, so the browser's address is not this page's to change. */
export const useIsCovered = (): boolean => useContext(Kept)?.isCovered ?? false;

/** The address of the page this is on, for the window over it. */
export const usePageAddress = (): Address | null => useContext(Kept);

/** The path of the page this is on, also while a window covers it. */
export function usePagePath(): string {
  const path = usePathname();
  return useContext(Kept)?.path ?? path;
}

/** The query of the page this is on, also while a window covers it. */
export function usePageSearch(): URLSearchParams {
  const live = useSearchParams();
  const kept = useContext(Kept);
  return new URLSearchParams(kept ? kept.search : live.toString());
}

/** What is in a window lives at the real address. */
export const WindowAddress = ({ children }: { children: ReactNode }) => <Kept value={null}>{children}</Kept>;
