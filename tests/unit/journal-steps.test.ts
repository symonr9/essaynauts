import { across, type JournalOrder, orderOf } from "@/features/worlds/client/journal-steps";
import type { JournalSpread } from "@/features/worlds/shared/worlds";

type Lists = { fauna: string[]; flora: string[] };
const SIDE = 6;
const many = (mark: string, count: number) => Array.from({ length: count }, (_, at) => `${mark}${at + 1}`);

/** The spreads of these finds, as the server gives them for both kinds. */
const spreadOf = ({ fauna, flora }: Lists, asked: number) => {
  const specimenPages = Math.max(1, Math.ceil(Math.max(fauna.length, flora.length) / SIDE));
  const page = Math.min(asked, specimenPages);
  const side = (all: string[]) => all.slice((page - 1) * SIDE, page * SIDE).map((id) => ({ id }));
  return { page, specimenPages, fauna: side(fauna), flora: side(flora) } as unknown as JournalSpread;
};

/** Steps one way until the button would be off. */
async function walk(lists: Lists, order: JournalOrder, by: -1 | 1, most = Infinity) {
  const canStep = (now: JournalOrder) => (by < 0 ? !now.isStart : now.entries.at(-1)!.page < now.pages);
  let reads = 0;
  for (let turn = 0; canStep(order) && turn < most; turn++) {
    expect(turn).toBeLessThan(100);
    order = await across(order, by, async (page) => (reads++, spreadOf(lists, page)));
  }
  return { order, ids: order.entries.map(({ id }) => id), reads };
}
const without = (all: string[], gone: string[]) => all.filter((id) => !gone.includes(id));

describe("BW-42 steps past the edge of a spread", () => {
  test("Next finds what moved up in one kind while the other stayed", async () => {
    for (const gone of [12, 7]) {
      const lists = { fauna: many("F", 14), flora: many("L", 12) };
      const { order } = await walk(lists, orderOf("", spreadOf(lists, 1)), 1, 1);
      expect(order.entries).toHaveLength(24);
      const left = { ...lists, fauna: lists.fauna.slice(gone) };
      const { ids } = await walk(left, order, 1);
      expect(ids.slice(24)).toEqual(["F13", "F14"]);
    }
  });

  test("Previous finds what a new find moved onto the first spread that was open", async () => {
    const lists = { fauna: many("F", 6), flora: many("L", 12) };
    const order = orderOf("", spreadOf(lists, 2));
    const { ids } = await walk({ ...lists, fauna: ["N", ...lists.fauna] }, order, -1);
    expect(new Set(ids)).toEqual(new Set(["N", ...lists.fauna, ...lists.flora]));
    expect(ids.slice(-7)).toEqual(["F6", ...many("L", 12).slice(6)]);
  });

  test("Next leaves out newer finds that moved everything down", async () => {
    const lists = { fauna: many("F", 6), flora: many("L", 8) };
    const order = orderOf("", spreadOf(lists, 1));
    const { ids } = await walk({ ...lists, flora: [...many("N", 6), ...lists.flora] }, order, 1);
    expect(ids.slice(12)).toEqual(["L7", "L8"]);
  });

  test("Previous leaves out later finds that took the place of the ones that left", async () => {
    const lists = { fauna: [], flora: many("L", 18) };
    const order = orderOf("", spreadOf(lists, 2));
    const left = {
      fauna: [],
      flora: without(
        lists.flora,
        order.entries.map(({ id }) => id),
      ),
    };
    const { ids } = await walk(left, order, -1);
    expect(ids).toEqual(lists.flora.slice(0, 12));
  });

  test("a direction with nothing left says so", async () => {
    const lists = { fauna: [], flora: many("L", 12) };
    const order = orderOf("", spreadOf(lists, 2));
    const left = { fauna: [], flora: lists.flora.slice(6) };
    const back = await across(order, -1, async (page) => spreadOf(left, page));
    expect(back.isStart).toBe(true);
    const { order: end } = await walk(left, orderOf("", spreadOf(left, 1)), 1);
    expect(end.entries).toHaveLength(6);
  });

  test("no find is skipped or repeated, whatever left the list or joined it", async () => {
    let seed = 7;
    const roll = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
    for (let round = 0; round < 3000; round++) {
      const lists: Lists = { fauna: many("F", roll(40)), flora: many("L", 1 + roll(40)) };
      const start = 1 + roll(spreadOf(lists, 1).specimenPages);
      let { order } = await walk(lists, orderOf("", spreadOf(lists, start)), 1, roll(4));
      ({ order } = await walk(lists, order, -1, roll(3)));
      const reached = order.entries.map(({ id }) => id);
      const lowest = order.entries[0]!.page;

      // Finds that were reached leave the list. Next still comes to every later one.
      const gone = reached.filter(() => roll(3) > 0);
      const left = { fauna: without(lists.fauna, gone), flora: without(lists.flora, gone) };
      const forward = await walk(left, order, 1);
      expect(new Set(forward.ids).size).toBe(forward.ids.length);
      const later = (["fauna", "flora"] as const).flatMap((kind) => lists[kind].slice((lowest - 1) * SIDE));
      expect(without(later, forward.ids)).toEqual([]);

      // New finds join at the top. Previous comes to every one before.
      const joined = {
        fauna: [...many("NF", roll(SIDE + 1)), ...lists.fauna],
        flora: [...many("NL", roll(SIDE + 1)), ...lists.flora],
      };
      const back = await walk(joined, order, -1);
      expect(new Set(back.ids).size).toBe(back.ids.length);
      const top = order.entries.at(-1)!.page;
      const earlier = (["fauna", "flora"] as const).flatMap((kind) => {
        const all = lists[kind].slice(0, top * SIDE);
        return [...joined[kind].filter((id) => id.startsWith("N")), ...all];
      });
      if (lowest > 1) expect(without(earlier, back.ids)).toEqual([]);
    }
  });
});
