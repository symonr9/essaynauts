"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { api } from "@/ui/api";
import { useIsCovered, usePageSearch } from "@/ui/page-address";
import type { Direction } from "@/ui/switch";
import { keptAt, leaveFor } from "@/ui/use-kept";
import { TIERS } from "../shared/random";
import {
  JOURNAL_KINDS,
  JOURNAL_SORTS,
  JOURNAL_VIEWS,
  type JournalKind,
  type JournalOrder,
  type JournalSort,
  type JournalView,
} from "../shared/worlds";

/** What the Field Journal shows: its search and filters, their order, the view and the page. */
export interface JournalPlace {
  q: string;
  /** The work it came from. */
  book: string;
  /** The planet it lives on, or "none" for finds without one. */
  planet: string;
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
  planet: "",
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

/** Links that lead to a new find. FRESH tells them from Back, which keeps the words that were searched. */
const FRESH = "fresh";
export const freshJournal = (kind: JournalKind) => `/journal?kind=${kind}&${FRESH}=1`;
/** The finds that came from one work. */
export const bookJournal = (bookId: string, kind: JournalKind) => `${freshJournal(kind)}&book=${bookId}`;
/** The finds that have no planet yet. */
export const unplacedJournal = () => `${freshJournal("both")}&planet=none`;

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
    planet: search.get("planet") ?? "",
    since: day("since"),
    until: day("until"),
    tier: one("tier", TIERS as readonly string[], ""),
    unwritten: one("unwritten", ["1"], "" as string),
    favorite: one("favorite", ["1"], "" as string),
    kind: one("kind", values(JOURNAL_KINDS), START.kind),
    sort: one("sort", values(JOURNAL_SORTS), START.sort),
    dir: one("dir", ["asc", "desc"], START.dir),
    view: one("view", values(JOURNAL_VIEWS), START.view),
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}

/** The reader has looked at these. A mark that stays a little longer is no reason for a message. */
export const markSeen = (ids: string[]) => void api("POST", "/journal/seen", { ids }).catch(() => {});

/** What an entry's window steps through. The journal leaves its question, and the window reads the whole order once. */
export interface JournalSteps {
  query: string;
  /** How many Flora and Fauna there are. */
  total: number;
  order?: JournalOrder;
}
export const JOURNAL_STEPS = "journal:steps";

/** The entry that opened the window, once a step has led away from it. */
let opener = "";
/** The entry a window showed last. */
let entry = "";
export const showedEntry = (id: string) => void (entry = id);
let turn: ((page: number) => void) | null = null;
/** Turn the journal under a window as a step leaves an entry, so that closing the window finds the one it last showed. */
export function turnJournal(page: number, from: string) {
  opener ||= from;
  turn?.(page);
}
/** Where the steps in a window that just closed began and ended, or null if there were none. */
export function takeSteps(): { opener: string; entry: string } | null {
  const steps = opener ? { opener, entry } : null;
  opener = "";
  return steps;
}

/**
 * The reader's place in the journal. The address holds it through Back and a reload. This tab also remembers it, with
 * the words that were searched, for a link that only leads to the journal.
 */
export function useJournalPlace(onVisit: () => void): [JournalPlace, (next: Partial<JournalPlace>) => void] {
  const search = usePageSearch().toString();
  const isCovered = useIsCovered();
  const [place, setPlace] = useState<JournalPlace>(() => {
    const kept = keptAt<JournalPlace>(KEY);
    if (!kept) return placeAt(new URLSearchParams(search));
    // Back can open an entry again, and steps in its window may have turned the journal since that address was kept.
    return !search || isCovered || search === addressOf(kept) ? kept : placeAt(new URLSearchParams(search));
  });
  const address = addressOf(place);
  useEffect(() => leaveFor(KEY, place), [place]);
  const before = useRef(search);
  /** Addresses written here that the router has yet to report. */
  const written = useRef<string[]>([]);
  const write = (next: string) => {
    written.current.push(next);
    window.history.replaceState(null, "", next ? `?${next}` : window.location.pathname);
  };
  const visit = useEffectEvent(() => {
    const next = placeAt(new URLSearchParams(search));
    setPlace(next);
    onVisit();
    // The link may say more than the place does.
    if (addressOf(next) !== search) write(addressOf(next));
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
    write(address);
  }, [isCovered, search, address]);
  useEffect(() => {
    turn = (page) => setPlace((now) => ({ ...now, page }));
    return () => void (turn = null);
  }, []);
  // Any other change starts again at the first page.
  return [place, (next) => setPlace((now) => ({ ...now, page: 1, ...next }))];
}
