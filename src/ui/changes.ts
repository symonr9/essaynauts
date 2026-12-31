/** Writes this tab has made or begun, and who reads again when a window that made some has closed. */
let writes = 0;
const begun = new Set<symbol>();
/** Begun before a window closed, so the page under it has not read what they change. */
let awaited = new Set<symbol>();
const readers = new Set<() => void>();

/** Around every request that may change something. Call the result with whether it did. */
export function beginWrite(): (isDone: boolean) => void {
  const write = Symbol();
  begun.add(write);
  return (isDone) => {
    begun.delete(write);
    if (isDone) {
      writes++;
      tellWritten();
    }
    // Each is read as it lands, because another may be a long answer from a model.
    if (awaited.delete(write) && isDone) tell();
  };
}
export const writesSoFar = () => writes;
export const isWriting = () => begun.size > 0;

/**
 * A design arrived that no write of this page made. Pages that show one read again. What the reader is choosing from or
 * writing in does not hear of it, because nothing of theirs changed.
 */
const waiters = new Set<() => void>();
export function onArrived(read: () => void): () => void {
  waiters.add(read);
  return () => void waiters.delete(read);
}
/** Which addresses hold planets, Flora or Fauna, and so change when a design arrives. */
export const showsArt = (path: string): boolean =>
  /^\/(homes?|books|essays|journal|spreads|planets|plants|discoveries)\b(?!.*\/research$)/.test(path);
export const tellArrived = (): void => {
  for (const read of [...waiters]) read();
};

/** Something may have been saved or found, so the numbers beside the navigation are counted again. */
const counters = new Set<() => void>();
export function onWritten(count: () => void): () => void {
  counters.add(count);
  return () => void counters.delete(count);
}
export const tellWritten = (): void => {
  for (const count of [...counters]) count();
};

/** A saved work or Note can bring something. Its reply says so, whichever page sent it. */
const earners = new Set<(earned: unknown) => void>();
export function onEarned(hear: (earned: unknown) => void): () => void {
  earners.add(hear);
  return () => void earners.delete(hear);
}
export function tellEarned(reply: unknown): void {
  if (typeof reply !== "object" || reply === null || !("earned" in reply)) return;
  for (const hear of [...earners]) hear(reply.earned);
}

function tell(): void {
  for (const read of [...readers]) read();
}
export function onChanged(read: () => void): () => void {
  readers.add(read);
  return () => void readers.delete(read);
}
/** Read again now, and once more as each change that is still being saved lands. */
export function readAgain(): void {
  awaited = new Set(begun);
  tell();
}
