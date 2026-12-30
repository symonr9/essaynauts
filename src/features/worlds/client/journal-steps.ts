import type { JournalSpread } from "../shared/worlds";

const KINDS = ["fauna", "flora"] as const;
type Kind = (typeof KINDS)[number];

/** What the Field Journal shows, and what steps through its entries have reached since. */
export interface JournalOrder {
  /** What the journal asked for, without a page. */
  query: string;
  /** Spreads of Flora and Fauna. The artifacts after them have no entries. */
  pages: number;
  /** Nothing stands before the first entry. */
  isStart: boolean;
  entries: { id: string; kind: Kind; page: number }[];
}

const entriesOn = (spread: JournalSpread, kind: Kind) =>
  spread[kind].map(({ id }) => ({ id, kind, page: spread.page }));

export const orderOf = (query: string, spread: JournalSpread): JournalOrder => ({
  query,
  pages: spread.specimenPages,
  isStart: spread.page === 1,
  entries: KINDS.flatMap((kind) => entriesOn(spread, kind)),
});

/**
 * The order with the entries past its last one, or before its first.
 *
 * An observation or a heart can take entries off a filtered list, and later ones then move up. A new find moves them
 * all down. Fauna and Flora move apart from each other, so each kind has an edge of its own: the entry nearest to the
 * unread ones that was reached before and is still listed. Only what stands past that edge is new.
 */
export async function across(
  order: JournalOrder,
  by: -1 | 1,
  read: (page: number) => Promise<JournalSpread>,
): Promise<JournalOrder> {
  const known = new Set(order.entries.map((one) => one.id));
  const spreads = new Map<number, JournalSpread>();
  const open = async (page: number) => {
    const spread = spreads.get(page) ?? (await read(page));
    spreads.set(page, spread);
    // A page past the end gives the last one.
    spreads.set(spread.page, spread);
    return spread;
  };
  const near = await open(by > 0 ? order.entries.at(-1)!.page : order.entries[0]!.page);
  const reached = order.entries.map((one) => one.page);
  const low = Math.min(...reached, near.page);
  const high = Math.min(Math.max(...reached), near.specimenPages);
  const between = (from: number, to: number) =>
    Array.from({ length: Math.max(0, to - from + 1) }, (_, at) => from + at);

  const fresh: JournalOrder["entries"] = [];
  for (const kind of KINDS) {
    const wasReached = order.entries.some((one) => one.kind === kind);
    // One spread more, in case new finds moved every known entry there.
    const beyond = high < near.specimenPages ? [high + 1] : [];
    const search = by > 0 ? [...between(low, high).reverse(), ...beyond] : [...between(low, high), ...beyond];
    let edge: number | null = null;
    if (wasReached)
      for (const page of search) {
        if (!(await open(page))[kind].some(({ id }) => known.has(id))) continue;
        edge = page;
        break;
      }
    // With no edge left, what was reached is off the list and later finds stand in its place. A kind that never was
    // reached had run out before the first spread, so all of it stands before.
    if (edge === null && wasReached !== by > 0) continue;
    const pages = by > 0 ? between(edge ?? low, high) : between(low, edge ?? high);
    for (const page of pages) {
      const side = entriesOn(await open(page), kind);
      const isKnown = side.map((one) => known.has(one.id));
      if (page !== edge) fresh.push(...side);
      else if (by > 0) fresh.push(...side.slice(isKnown.lastIndexOf(true) + 1));
      else fresh.push(...side.slice(0, isKnown.indexOf(true)));
    }
  }

  let page = by > 0 ? high : low;
  const isUnread = (one: { id: string }) => !known.has(one.id);
  while (!fresh.some(isUnread) && (by > 0 ? page < near.specimenPages : page > 1)) {
    page += by;
    const spread = await open(page);
    fresh.push(...KINDS.flatMap((kind) => entriesOn(spread, kind)));
  }
  const unread = fresh
    .filter(isUnread)
    .sort((one, other) => one.page - other.page || KINDS.indexOf(one.kind) - KINDS.indexOf(other.kind));
  // With nothing more there, the button says so.
  if (!unread.length)
    return by > 0 ? { ...order, pages: order.entries.at(-1)!.page } : { ...order, isStart: true };
  return by > 0
    ? { ...order, pages: near.specimenPages, entries: [...order.entries, ...unread] }
    : { ...order, pages: near.specimenPages, isStart: false, entries: [...unread, ...order.entries] };
}
