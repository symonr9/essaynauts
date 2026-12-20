import type { EssayDocument } from "../shared/document";

/** Text that outlived its editor, with the saved revision it was written on. */
export interface Unsaved {
  title: string;
  document: EssayDocument;
  revision: number;
}

interface Saver {
  readonly dirty: boolean;
  flush: () => Promise<boolean>;
  /** Start no more saves, and wait for one that is already running. */
  stop: () => Promise<void>;
}

interface Closed {
  read: () => Unsaved;
  saver?: Saver;
  timer?: ReturnType<typeof setTimeout>;
}

const closed = new Map<string, Closed>();

const warn = (event: BeforeUnloadEvent) => {
  if (closed.size) event.preventDefault();
};

function hold(id: string, entry: Closed) {
  closed.set(id, entry);
  window.addEventListener("beforeunload", warn);
}

/** Forget this text because it is saved, open again or discarded by the writer. */
export function forget(id: string): void {
  clearTimeout(closed.get(id)?.timer);
  closed.delete(id);
  if (!closed.size) window.removeEventListener("beforeunload", warn);
}

/** Keep text that can no longer be saved over the current essay. */
export const keep = (id: string, text: Unsaved) => hold(id, { read: () => text });

interface Watch {
  read: () => Unsaved;
  /** Tell the server that this tab still holds text, so Quit waits for it. */
  onWaiting: () => void;
  onSaved: () => void;
}

/** Finish saving an essay whose page closed. Tries until it succeeds or the essay opens again. */
export function finishSaving(id: string, saver: Saver, { read, onWaiting, onSaved }: Watch): void {
  const entry: Closed = { read, saver };
  let pause = 1000;
  const attempt = async () => {
    onWaiting();
    const saved = await saver.flush();
    if (closed.get(id) !== entry) return;
    if (saved) {
      forget(id);
      onSaved();
      return;
    }
    onWaiting();
    pause = Math.min(pause * 2, 20_000);
    entry.timer = setTimeout(() => void attempt(), pause);
  };
  hold(id, entry);
  // Waiting a moment lets an editor that is only being replaced claim its text first.
  entry.timer = setTimeout(() => void attempt(), 0);
}

/** Text still waiting for this essay. Background saving stops first, so it cannot race the new editor. */
export async function waitingText(id: string): Promise<Unsaved | null> {
  const entry = closed.get(id);
  if (!entry) return null;
  clearTimeout(entry.timer);
  await entry.saver?.stop();
  if (entry.saver && !entry.saver.dirty) {
    forget(id);
    return null;
  }
  return entry.read();
}
