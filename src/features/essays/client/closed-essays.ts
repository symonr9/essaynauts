import type { EssayDocument } from "../shared/document";

/** Text that is not saved, with the saved revision it was written on. */
export interface Unsaved {
  title: string;
  document: EssayDocument;
  revision: number;
}

interface Saver {
  readonly dirty: boolean;
  readonly settled: boolean;
  flush: () => Promise<boolean>;
  /** Start no more saves, and wait for one that is already running. */
  stop: () => Promise<void>;
  resume: () => void;
}

interface Watch {
  read: () => Unsaved;
  /** Tell the server that this tab still holds text, so Quit waits for it. */
  onWaiting: () => void;
  onSaved: () => void;
}

interface Closed extends Watch {
  saver: Saver;
  timer?: ReturnType<typeof setTimeout>;
  /** Only the newest run of attempts may continue. */
  run: number;
  pause: number;
}

/** Essays whose page closed before their text was saved. Their saves continue in the background. */
const closed = new Map<string, Closed>();
/** Older text that a newer saved version overtook. Only the writer can discard it. */
const overtaken = new Map<string, Unsaved[]>();

const warn = (event: BeforeUnloadEvent) => event.preventDefault();

function watchTab() {
  if (closed.size || overtaken.size) window.addEventListener("beforeunload", warn);
  else window.removeEventListener("beforeunload", warn);
}

export const overtakenText = (id: string): Unsaved[] => overtaken.get(id) ?? [];

export function keepOvertaken(id: string, text: Unsaved): void {
  const kept = overtakenText(id);
  // Two checks can find the newer version at once, and each hands over the same text.
  const same = JSON.stringify(text);
  if (!kept.some((item) => JSON.stringify(item) === same)) overtaken.set(id, [...kept, text]);
  watchTab();
}

export function discardOvertaken(id: string, text: Unsaved): void {
  const left = overtakenText(id).filter((item) => item !== text);
  if (left.length) overtaken.set(id, left);
  else overtaken.delete(id);
  watchTab();
}

/** An open editor has this text now, or it is saved. */
export function claim(id: string): void {
  clearTimeout(closed.get(id)?.timer);
  closed.delete(id);
  watchTab();
}

function attemptSoon(id: string, entry: Closed, delay: number) {
  clearTimeout(entry.timer);
  const run = ++entry.run;
  const isCurrent = () => closed.get(id) === entry && entry.run === run;
  entry.timer = setTimeout(async () => {
    entry.onWaiting();
    const saved = await entry.saver.flush();
    if (!isCurrent()) return;
    if (saved) {
      claim(id);
      entry.onSaved();
      return;
    }
    entry.onWaiting();
    entry.pause = Math.min(entry.pause * 2, 20_000);
    attemptSoon(id, entry, entry.pause);
  }, delay);
}

/** Finish saving an essay whose page closed. Tries until it succeeds or an editor claims the text. */
export function finishSaving(id: string, saver: Saver, watch: Watch): void {
  const entry: Closed = { ...watch, saver, run: 0, pause: 1000 };
  closed.set(id, entry);
  watchTab();
  // Waiting a moment lets an editor that is only being replaced claim its text first.
  attemptSoon(id, entry, 0);
}

/**
 * Text still waiting for this essay. Background saving pauses, so it cannot race the editor about to open. Follow
 * this with claim once the editor has the text, or with resumeSaving if no editor opened.
 */
export async function waitingText(id: string): Promise<Unsaved | null> {
  const entry = closed.get(id);
  if (!entry) return null;
  clearTimeout(entry.timer);
  entry.run++;
  // Repeat a save whose reply was lost, or its own revision would look like one from another tab.
  if (!entry.saver.settled) await entry.saver.flush();
  await entry.saver.stop();
  if (closed.get(id) !== entry) return null;
  if (entry.saver.dirty) return entry.read();
  claim(id);
  return null;
}

/** The reader left again before an editor claimed the text, so carry on saving it. */
export function resumeSaving(id: string): void {
  const entry = closed.get(id);
  if (!entry) return;
  entry.saver.resume();
  attemptSoon(id, entry, 0);
}
