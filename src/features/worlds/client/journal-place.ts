"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useIsCovered, usePageSearch } from "@/ui/page-address";
import type { Direction } from "@/ui/switch";
import { keptAt, leaveFor } from "@/ui/use-kept";
import { TIER_LABEL } from "../shared/random";
import {
  JOURNAL_KINDS,
  JOURNAL_SORTS,
  JOURNAL_VIEWS,
  type JournalKind,
  type JournalSort,
  type JournalView,
} from "../shared/worlds";

/** What the Field Journal shows: its search and filters, their order, the view and the page. */
export interface JournalPlace {
  q: string;
  book: string;
  /** Days as the reader's calendar shows them. Both are included. */
  since: string;
  until: string;
  tier: string;
  /** "1" when on. */
  unwritten: string;
  favorite: string;
  kind: JournalKind;
  sort: JournalSort;
  dir: Direction;
  view: JournalView;
  page: number;
}
export const START: JournalPlace = {
  q: "",
  book: "",
  since: "",
  until: "",
  tier: "",
  unwritten: "",
  favorite: "",
  kind: "fauna",
  sort: "found",
  dir: "desc",
  view: "journal",
  page: 1,
};
const KEY = "journal";

/** The place as an address. Searched words may be private, so they stay out, and so does a page among their results. */
export function addressOf(place: JournalPlace): string {
  const named = Object.entries(place).filter(
    ([key, value]) =>
      key !== "q" && !(key === "page" && place.q) && value !== START[key as keyof JournalPlace],
  );
  return new URLSearchParams(named.map(([key, value]) => [key, String(value)])).toString();
}

/** Read a place from an address. Whatever it says wrong or leaves out is as the journal starts. */
export function placeAt(search: URLSearchParams): JournalPlace {
  const one = <Value extends string>(key: string, options: readonly Value[], or: Value): Value =>
    options.find((value) => value === search.get(key)) ?? or;
  const values = <Value extends string>(options: readonly { value: Value }[]) =>
    options.map(({ value }) => value);
  const day = (key: string) => (/^\d{4}-\d{2}-\d{2}$/.test(search.get(key) ?? "") ? search.get(key)! : "");
  const page = Number(search.get("page"));
  return {
    q: "",
    book: search.get("book") ?? "",
    since: day("since"),
    until: day("until"),
    tier: one("tier", Object.keys(TIER_LABEL), ""),
    unwritten: one("unwritten", ["1"], "" as string),
    favorite: one("favorite", ["1"], "" as string),
    kind: one("kind", values(JOURNAL_KINDS), START.kind),
    sort: one("sort", values(JOURNAL_SORTS), START.sort),
    dir: one("dir", ["asc", "desc"], START.dir),
    view: one("view", values(JOURNAL_VIEWS), START.view),
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}

/** Turn the journal under a window, so that closing the window finds the entry it last showed. */
let turn: ((page: number) => void) | null = null;
export const turnJournal = (page: number) => turn?.(page);
/** The entry a window showed last, which gets focus if the journal turned under the window. */
let entry = "";
export const showedEntry = (id: string) => void (entry = id);
export const lastEntry = () => entry;

/**
 * The reader's place in the journal. The address holds it through Back and a reload. This tab also remembers it, with
 * the words that were searched, for a link that only leads to the journal.
 */
export function useJournalPlace(onVisit: () => void): [JournalPlace, (next: Partial<JournalPlace>) => void] {
  const search = usePageSearch().toString();
  const isCovered = useIsCovered();
  const [place, setPlace] = useState<JournalPlace>(() => {
    const kept = keptAt<JournalPlace>(KEY) ?? START;
    // Back can open an entry again, and steps in its window may have turned the journal since that address was kept.
    return !search || isCovered || search === addressOf(kept) ? kept : placeAt(new URLSearchParams(search));
  });
  const address = addressOf(place);
  useEffect(() => leaveFor(KEY, place), [place]);
  const before = useRef(search);
  /** Addresses written here that the router has yet to report. */
  const written = useRef<string[]>([]);
  const visit = useEffectEvent(() => {
    const next = placeAt(new URLSearchParams(search));
    setPlace(next);
    onVisit();
  });
  useEffect(() => {
    if (isCovered) return;
    const isMoved = before.current !== search;
    before.current = search;
    const own = written.current.lastIndexOf(search);
    written.current = written.current.slice(own + 1);
    if (search === address) return;
    // A link led to another place in the journal that is already open. A bare link only leads back to it.
    if (isMoved && own < 0 && search) return visit();
    written.current.push(address);
    window.history.replaceState(null, "", address ? `?${address}` : window.location.pathname);
  }, [isCovered, search, address]);
  useEffect(() => {
    turn = (page) => setPlace((now) => ({ ...now, page }));
    return () => void (turn = null);
  }, []);
  // Any other change starts again at the first page.
  return [place, (next) => setPlace((now) => ({ ...now, page: 1, ...next }))];
}
