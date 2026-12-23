import "server-only";

interface Writer {
  tab: string;
  dirty: boolean;
  seen: number;
}

/** A tab that stops reporting gives up its turn after this long. Browsers slow the timers of hidden tabs. */
const TURN_MS = 8_000;
/** A hidden tab may report only once a minute. Remember its unsaved text for longer than that. */
const UNSAVED_MS = 90_000;
/** Far more tabs than anyone uses. Keeps a runaway page from filling memory. */
const MAX_OPEN = 500;

/**
 * Which tab may write to each open essay, and whether it holds text that is not saved yet. This lives in memory
 * because it describes open tabs. The revision check at commit still protects the stored essay.
 */
export class Writers {
  private readonly open = new Map<string, Writer>();
  private quittingSince: number | null = null;

  constructor(private readonly now: () => number) {}

  get quitting(): boolean {
    return this.quittingSince !== null;
  }

  /** Report from an open editor. Returns whether this tab is the one that may write. */
  report(essayId: string, tab: string, dirty: boolean, take = false): boolean {
    const now = this.now();
    const current = this.open.get(essayId);
    if (current && current.tab !== tab) {
      const lapsed = now - current.seen > TURN_MS;
      if (!(lapsed || (take && !current.dirty))) return false;
    }
    if (!current) {
      for (const [key, { seen }] of this.open) if (now - seen > UNSAVED_MS) this.open.delete(key);
      if (this.open.size >= MAX_OPEN) return false;
    }
    this.open.set(essayId, { tab, dirty, seen: now });
    return true;
  }

  /** A save may come only from the tab whose turn it is. */
  mayWrite(essayId: string, tab: string): boolean {
    const current = this.open.get(essayId);
    return !current || current.tab === tab || this.now() - current.seen > TURN_MS;
  }

  release(essayId: string, tab: string): void {
    if (this.open.get(essayId)?.tab === tab) this.open.delete(essayId);
  }

  /** Wait until every open editor has reported that its text is saved. Returns false if one could not. */
  async settle(timeout: number, pause = 100): Promise<boolean> {
    const began = this.now();
    const deadline = performance.now() + timeout;
    this.quittingSince = began;
    const waiting = () =>
      [...this.open.values()].some((writer) => {
        const age = this.now() - writer.seen;
        if (writer.dirty) return age < UNSAVED_MS;
        // A clean report from before Quit may be out of date while the tab is still active.
        return writer.seen <= began && age < TURN_MS;
      });
    while (waiting()) {
      if (performance.now() > deadline) {
        this.resume();
        return false;
      }
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
    return true;
  }

  resume(): void {
    this.quittingSince = null;
  }
}
