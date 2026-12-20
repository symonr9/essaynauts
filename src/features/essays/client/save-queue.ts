export type SaveState = "saved" | "pending" | "saving" | "failed";

interface Options<Payload> {
  /** Describe the open text now. Called only when a save starts. */
  read: () => Payload;
  send: (payload: Payload) => Promise<void>;
  onState: (state: SaveState, error?: unknown) => void;
  /**
   * True when a failure leaves it unknown whether the save was stored. A repeat can fail before the server looks at it,
   * which says nothing about the first try.
   */
  isUncertain: (error: unknown, isRepeat: boolean) => boolean;
  idle?: number;
  longest?: number;
}

/**
 * Decides when to save. One save runs at a time, a pause of 400 ms starts one, and continuous typing never waits
 * longer than two seconds. Text typed during a save stays unsaved until a later save confirms it.
 */
export class SaveQueue<Payload> {
  private edit = 0;
  private savedEdit = 0;
  private firstUnsaved: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;
  private running: Promise<boolean> | null = null;
  /** Repeat exactly this after an uncertain failure, so the server can recognize a save it already stored. */
  private uncertain: { payload: Payload; edit: number } | null = null;

  constructor(private readonly options: Options<Payload>) {}

  get dirty(): boolean {
    return this.edit !== this.savedEdit;
  }

  /** True when no reply is outstanding, so the last known revision is this queue's own. */
  get settled(): boolean {
    return !this.running && !this.uncertain;
  }

  changed(): void {
    this.edit++;
    this.firstUnsaved ??= Date.now();
    if (!this.running) this.options.onState("pending");
    this.schedule();
  }

  private schedule(): void {
    clearTimeout(this.timer);
    if (this.stopped) return;
    const { idle = 400, longest = 2000 } = this.options;
    const left = (this.firstUnsaved ?? Date.now()) + longest - Date.now();
    this.timer = setTimeout(() => void this.flush(), Math.max(0, Math.min(idle, left)));
  }

  /** Save everything typed so far. Returns false when some text is still unsaved. */
  async flush(): Promise<boolean> {
    clearTimeout(this.timer);
    while (this.running) await this.running;
    while (this.dirty) {
      if (this.stopped) return false;
      this.running = this.attempt();
      const saved = await this.running;
      this.running = null;
      if (!saved) return false;
    }
    return true;
  }

  private async attempt(): Promise<boolean> {
    const { payload, edit } = this.uncertain ?? { payload: this.options.read(), edit: this.edit };
    this.firstUnsaved = null;
    this.options.onState("saving");
    try {
      await this.options.send(payload);
    } catch (error) {
      this.uncertain = this.options.isUncertain(error, this.uncertain !== null) ? { payload, edit } : null;
      this.options.onState("failed", error);
      return false;
    }
    this.uncertain = null;
    this.savedEdit = edit;
    this.options.onState(this.dirty ? "pending" : "saved");
    return true;
  }

  /** Start no more saves, and wait for one that is already running. */
  async stop(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    while (this.running) await this.running;
  }

  resume(): void {
    this.stopped = false;
  }
}
