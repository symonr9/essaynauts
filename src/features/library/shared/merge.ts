import { z } from "zod";

/** Bring one entry into another. The revisions are the ones the reader saw when they were asked. */
export const mergeInput = z.strictObject({
  from: z.string().min(1).max(64),
  baseRevision: z.int().positive(),
  fromRevision: z.int().positive(),
});

/** What a merge would do, so the reader can be asked first. */
export interface MergePreview {
  from: { id: string; title: string; author: string; revision: number };
  /** How many of each this entry gains. */
  notes: number;
  essays: number;
  tags: number;
  editions: number;
  /** The other entry's editions, which may hold words that are not saved. */
  editionIds: string[];
  residents: number;
  /** Flora both earned and nobody has seen yet. One of each stays. */
  flora: number;
  /** Values this entry leaves blank and does not take, because they could describe another reading or source. */
  startedOn: string | null;
  finishedOn: string | null;
  description: boolean;
  /** Notes that name an episode for each entry. A Note linked to one work has room for one. */
  parts: number;
  /** An entry has one world and one artifact, and two worlds share one event. These have no place afterwards. */
  world: boolean;
  artifacts: number;
  events: number;
  /** The two worlds share an event, and one world cannot share one with itself. */
  between: boolean;
}
