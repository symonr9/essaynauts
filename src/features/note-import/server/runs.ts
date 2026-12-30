import "server-only";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { answersOff, stopped } from "@/features/answers/server/providers";
import { present, readAnswers } from "@/features/answers/server/settings";
import { canAnswer, type SavedAnswers } from "@/features/answers/shared/answers";
import { importSource } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { isComing, type Proposal } from "../shared/import";
import type { ImportRun, SavedReview, SavedSources, StoredReview } from "../shared/sources";
import { propose, titleOf } from "./import";
import { gone, listStored, mine, own, sortSources } from "./sources";

/*
 * Sorting goes on when the page that began it is gone. What is wanted stands beside each row, so the next start of the
 * app can go on with it. Requests to a model go one after the other, whichever import they are for.
 */

/** The limits of a provider are counted by the minute. */
export const LIMIT_MS = 60_000;

interface State {
  /** The run through the long import. */
  sources: { control: AbortController; isLimited: boolean } | null;
  /** Why the last run ended early. */
  error: string | null;
  /** Pastes of their own that are being sorted. */
  alone: Map<string, AbortController>;
  /** Why one of those could not be sorted. It is forgotten when the app closes. */
  problems: Map<string, string>;
  /** Pastes that were stopped before they arrived. */
  early: Set<string>;
  /** The last piece of work in line. */
  tail: Promise<unknown>;
  isClosing: boolean;
}
const states = new WeakMap<App, State>();
function stateOf(app: App): State {
  const known = states.get(app);
  if (known) return known;
  const state: State = {
    sources: null,
    error: null,
    alone: new Map(),
    problems: new Map(),
    early: new Set(),
    tail: Promise.resolve(),
    isClosing: false,
  };
  states.set(app, state);
  // What is wanted stays in the library, and the next start goes on from there.
  app.closers.push(() => {
    state.isClosing = true;
    state.sources?.control.abort();
    for (const control of state.alone.values()) control.abort();
  });
  return state;
}
const isOver = (state: State, error: unknown) =>
  state.isClosing || (error instanceof AppError && error.code === "closing");

/** Wait for the work before this. Stopping ends the wait as well. */
async function inLine<T>(state: State, signal: AbortSignal, work: () => Promise<T>): Promise<T> {
  const before = state.tail;
  let done = () => {};
  state.tail = before.then(() => new Promise<void>((resolve) => (done = resolve)));
  try {
    await new Promise<void>((resolve, reject) => {
      signal.addEventListener("abort", () => reject(stopped()), { once: true });
      if (signal.aborted) reject(stopped());
      else void before.then(() => resolve());
    });
    return await work();
  } finally {
    // The one after this waits for the one before it, also when this gave up its place.
    void before.then(() => done());
  }
}

const pause = (time: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const end = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", end);
      resolve();
    };
    const timer = setTimeout(end, time);
    signal.addEventListener("abort", end);
  });

/** Everything that waits, and whether something works on it. */
export function listSources(app: App): SavedSources {
  const { sources, reviews, draft } = listStored(app);
  const state = stateOf(app);
  const isWanted = sources.some(({ isWanted }) => isWanted);
  const run: ImportRun = {
    isRunning: state.sources !== null,
    isLimited: state.sources?.isLimited ?? false,
    isPaused: state.sources === null && isWanted && state.error === null,
    error: state.error,
  };
  const stateIn = ({ id, state: stored, isWanted }: StoredReview): SavedReview["state"] =>
    stored === "sorted"
      ? "sorted"
      : state.alone.has(id)
        ? "sorting"
        : // One that failed while the disk was full is still marked. It would only fail again.
          isWanted && !state.problems.has(id)
          ? "paused"
          : "failed";
  const bare = <T extends { isWanted: boolean }>({ isWanted, ...rest }: T) => {
    void isWanted;
    return rest;
  };
  return {
    sources: sources.map(bare),
    reviews: reviews.map((review) => ({
      ...bare(review),
      state: stateIn(review),
      error: state.problems.get(review.id) ?? null,
    })),
    run,
    draft,
  };
}

const hasModel = (app: App) => canAnswer(present(readAnswers(app)));
/** Who reads the notes. The reader chose this one, so no other goes on with them. */
export const readerOf = ({ provider, claudeModel, ollamaModel, ollamaCloudModel }: SavedAnswers): string =>
  [
    provider,
    { off: "", claude: claudeModel, ollama: ollamaModel, "ollama-cloud": ollamaCloudModel }[provider],
  ].join(" ");
const mustBe = (app: App, reader: string) => {
  const settings = readAnswers(app);
  if (settings.provider === "off") throw answersOff();
  if (readerOf(settings) !== reader)
    throw new AppError(
      "reader_changed",
      409,
      "Your AI settings changed, so we stopped sorting. Sort again to continue with the new settings.",
    );
};

/** Sort everything that is left of the long import, and answer at once. */
export async function startRun(app: App, isPlain: boolean): Promise<SavedSources> {
  const state = stateOf(app);
  if (state.sources) return listSources(app);
  const sorting = isPlain || !hasModel(app) ? "plain" : readerOf(readAnswers(app));
  await app.write((tx) =>
    tx
      .update(importSource)
      .set({ sorting })
      // With a model on, splitting is for what the model could not sort.
      .where(
        and(
          mine(app),
          inArray(importSource.state, isPlain && hasModel(app) ? ["failed"] : ["waiting", "failed"]),
        ),
      )
      .run(),
  );
  goOn(app, state);
  return listSources(app);
}

/** Begin or go on with a run. It ends when nothing is wanted anymore. */
function goOn(app: App, state: State): void {
  if (state.sources || state.isClosing) return;
  const run = { control: new AbortController(), isLimited: false };
  state.sources = run;
  state.error = null;
  void work(app, state, run)
    .catch((error: unknown) => {
      // Stopped, and maybe begun again since.
      if (isOver(state, error) || state.sources !== run) return;
      if (!(error instanceof AppError && error.code === "answer_stopped" && run.control.signal.aborted))
        state.error =
          error instanceof AppError ? error.message : "Sorting stopped because something went wrong.";
      return forgetWanted(app);
    })
    .catch(() => {})
    .finally(() => {
      if (state.sources === run) state.sources = null;
    });
}

const forgetWanted = async (app: App) => {
  await app.write((tx) => tx.update(importSource).set({ sorting: null }).where(mine(app)).run());
};
const wanted = (app: App) =>
  app.db
    .select({ id: importSource.id, sorting: importSource.sorting })
    .from(importSource)
    .where(
      and(mine(app), isNotNull(importSource.sorting), inArray(importSource.state, ["waiting", "failed"])),
    )
    .all();

async function work(app: App, state: State, run: NonNullable<State["sources"]>): Promise<void> {
  const { signal } = run.control;
  let before = Infinity;
  let total = Infinity;
  for (let left = wanted(app); left.length; left = wanted(app)) {
    const reader = left[0]!.sorting!;
    const isPlain = reader === "plain";
    const only = left.filter(({ sorting }) => sorting === reader).map(({ id }) => id);
    const round = await inLine(state, signal, () => {
      if (!isPlain) mustBe(app, reader);
      return sortSources(app, { isPlain, only }, { signal });
    });
    if (signal.aborted) throw stopped();
    if (!round.limit) {
      before = Infinity;
      // Each round settles something. If one ever does not, this must not go on forever.
      if (left.length >= total) throw new Error("A round settled nothing.");
      total = left.length;
      continue;
    }
    // It waits once. When that changed nothing, the reader decides.
    if (before === round.left.length) throw new AppError("limit", 429, round.limit);
    before = round.left.length;
    run.isLimited = true;
    await pause(LIMIT_MS, signal);
    run.isLimited = false;
    if (signal.aborted) throw stopped();
  }
}

/** Stop the long import. What is sorted stays. */
export async function stopRun(app: App): Promise<SavedSources> {
  const state = stateOf(app);
  state.sources?.control.abort();
  state.sources = null;
  state.error = null;
  await forgetWanted(app);
  return listSources(app);
}

/** Go on with everything that the last close of the app cut short. */
export function resume(app: App): SavedSources {
  const state = stateOf(app);
  if (wanted(app).length && state.error === null) goOn(app, state);
  const rows = app.db
    .select({ id: importSource.id })
    .from(importSource)
    .where(
      and(
        eq(importSource.ownerId, app.ownerId),
        eq(importSource.isAlone, true),
        eq(importSource.state, "waiting"),
        isNotNull(importSource.sorting),
      ),
    )
    .all();
  for (const { id } of rows)
    if (!state.alone.has(id) && !state.problems.has(id)) void sortAlone(app, id).catch(() => {});
  return listSources(app);
}

/** Try one paste again, or split it. */
export async function retryReview(app: App, id: string, isPlain: boolean): Promise<SavedSources> {
  const state = stateOf(app);
  if (!state.alone.has(id)) {
    const sorting = isPlain ? "plain" : readerOf(readAnswers(app));
    await app.write((tx) => {
      const { changes } = tx
        .update(importSource)
        .set({ state: "waiting", sorting })
        .where(
          and(
            own(app, id),
            eq(importSource.isAlone, true),
            inArray(importSource.state, ["waiting", "failed"]),
          ),
        )
        .run();
      if (!changes) throw gone();
    });
    void sortAlone(app, id).catch(() => {});
  }
  return listSources(app);
}

const MOST_EARLY = 100;
export async function stopReview(app: App, id: string): Promise<SavedSources> {
  const state = stateOf(app);
  const control = state.alone.get(id);
  if (control) control.abort();
  else {
    // It waits to be gone on with, or it is still on its way here.
    const isKnown = await app.write((tx) => {
      tx.update(importSource)
        .set({ state: "failed", sorting: null })
        .where(and(own(app, id), eq(importSource.isAlone, true), eq(importSource.state, "waiting")))
        .run();
      return tx.select({ id: importSource.id }).from(importSource).where(own(app, id)).get() !== undefined;
    });
    if (!isKnown) {
      if (state.early.size >= MOST_EARLY) state.early.clear();
      state.early.add(id);
    }
  }
  return listSources(app);
}
export const isStoppedEarly = (app: App, id: string) => stateOf(app).early.delete(id);

/** What was pasted, for a reader who goes back to it. */
export function readPasted(app: App, id: string): { text: string } {
  const row = app.db.select().from(importSource).where(own(app, id)).get();
  if (!row?.isAlone || !row.text) throw gone();
  return { text: row.text };
}

/** Sort one paste that is saved. When that fails it stays, with the reason. */
export async function sortAlone(app: App, id: string): Promise<Proposal> {
  const state = stateOf(app);
  const control = new AbortController();
  state.alone.set(id, control);
  state.problems.delete(id);
  const { signal } = control;
  try {
    const row = app.db.select().from(importSource).where(own(app, id)).get();
    if (!row) throw gone();
    const { text, bookId, sorting } = row;
    const isPlain = sorting === null || sorting === "plain";
    const ask = () => {
      // The reader changed their mind since. Splitting, or another model, is their choice to make.
      if (!isPlain) mustBe(app, sorting);
      return propose(app, { text, isPlain, bookId }, { signal });
    };
    const proposal = isPlain ? await ask() : await inLine(state, signal, ask);
    await app.write((tx) => {
      const { changes } = tx
        .update(importSource)
        .set({
          state: "sorted",
          sorting: null,
          title: titleOf(proposal, text),
          proposal: JSON.stringify(proposal),
          notes: proposal.notes.filter(isComing).length,
        })
        .where(and(own(app, id), eq(importSource.state, "waiting")))
        .run();
      if (!changes) throw gone();
      app.audit(tx, "note_import.review", null, `Notes ${proposal.notes.length}`);
    });
    return proposal;
  } catch (error) {
    if (!isOver(state, error)) {
      if (!(
        error instanceof AppError &&
        ["answer_stopped", "not_found"].includes(error.code) &&
        signal.aborted
      ))
        state.problems.set(
          id,
          error instanceof AppError ? error.message : "Sorting stopped because something went wrong.",
        );
      await app
        .write((tx) =>
          tx
            .update(importSource)
            .set({ state: "failed", sorting: null })
            .where(and(own(app, id), eq(importSource.state, "waiting")))
            .run(),
        )
        .catch(() => {});
    }
    throw error;
  } finally {
    state.alone.delete(id);
  }
}

/** The words are about to go, so nothing may be sent for them. */
export function letGo(app: App, id: string | null): void {
  const state = stateOf(app);
  if (id === null) {
    state.sources?.control.abort();
    state.sources = null;
    state.error = null;
  } else {
    state.alone.get(id)?.abort();
    state.problems.delete(id);
  }
}
