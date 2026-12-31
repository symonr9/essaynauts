"use client";

import { useSearchParams } from "next/navigation";
import { type ReactNode, useSyncExternalStore } from "react";
import type { IconName } from "@/ui/icon";

export const CATEGORIES = [
  { id: "general", title: "General", icon: "settings" },
  { id: "writing", title: "Writing", icon: "essay" },
  { id: "answers", title: "Search and AI", icon: "search" },
  { id: "worlds", title: "Planets", icon: "worlds" },
  { id: "data", title: "Your data", icon: "archive" },
] as const satisfies { id: string; title: string; icon: IconName }[];
export type Category = (typeof CATEGORIES)[number]["id"];

/** Places inside a category that a link can name. */
export const INSIDE: Record<string, Category> = {
  "book-search": "general",
  "cover-search": "general",
  completion: "writing",
  "smart-search": "answers",
  pace: "worlds",
  "ai-summaries": "answers",
  backup: "data",
  "note-import": "data",
  "export-writing": "data",
};

const followers = new Set<() => void>();
const readHash = () => window.location.hash.slice(1);
function onHash(changed: () => void) {
  // A link of Next.js, such as Settings in the rail, changes the address without a hashchange. Browsers without the
  // Navigation API keep the category that shows then.
  const later = () => queueMicrotask(changed);
  const { navigation } = window;
  followers.add(changed);
  window.addEventListener("hashchange", changed);
  navigation?.addEventListener("currententrychange", later);
  return () => {
    followers.delete(changed);
    window.removeEventListener("hashchange", changed);
    navigation?.removeEventListener("currententrychange", later);
  };
}

/** The place in the address, and the category that holds it. */
export function usePlace(): { place: string; category: Category } {
  const asked = useSearchParams().get("search");
  const place = useSyncExternalStore(onHash, readHash, () => "");
  const category = CATEGORIES.find(({ id }) => id === place)?.id ?? INSIDE[place];
  return { place, category: category ?? (asked && !place ? "answers" : "general") };
}

interface PlaceLinkProps {
  to: Category | keyof typeof INSIDE;
  "aria-current"?: "true";
  children: ReactNode;
}

/**
 * A link to a place on this page. Next.js cannot return to an entry that the browser made for a plain link, so this
 * one adds the entry through the history that Next.js watches.
 */
export function PlaceLink({ to, children, ...link }: PlaceLinkProps) {
  return (
    <a
      {...link}
      href={`#${to}`}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (readHash() !== to) window.history.pushState(null, "", `#${to}`);
        for (const changed of followers) changed();
      }}
    >
      {children}
    </a>
  );
}
