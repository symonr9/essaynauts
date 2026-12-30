import "server-only";
import { randomUUID } from "node:crypto";
import { type Db, type Library, LibraryError, openLibrary } from "../db/library";
import { auditEvent } from "../db/schema";
import { AppError, storageCode, storageError } from "../errors";
import { report } from "./diagnostics";
import { lockProfile, ProfileBusyError } from "./lock";
import { type Network, networkFor } from "./network";
import { openProfile, type Profile, ProfileError } from "./profile";
import { Sessions } from "./session";
import { finishRestore } from "./swap";
import { Writers } from "./writers";

export interface Clock {
  now(): Date;
}

/** How long to wait for open editors to send their latest text. */
export const SETTLE_MS = 8_000;
/** How long to wait for saves that already reached the server. */
export const DRAIN_MS = 8_000;

const UNFINISHED = {
  code: "restore_unfinished",
  message: "The restore hasn’t finished. Quit Essaynauts from the tray icon, then open it again to finish.",
};

/** Deliberate failures for automated checks. Only a test profile can set them. */
export interface Faults {
  abortWrites: boolean;
  hold: Promise<void> | null;
  release: (() => void) | null;
}

export class App {
  readonly faults: Faults = { abortWrites: false, hold: null, release: null };
  readonly writers = new Writers(() => this.clock.now().getTime());
  private readonly pending = new Set<Promise<unknown>>();
  private closing = false;
  /** One backup or restore at a time. It lives here because the start-up code and the routes are separate bundles. */
  private maintaining = false;
  /** While a backup copies pictures, none may be deleted. */
  keepFiles = false;
  readonly openedAt: number;
  /** Called after every committed write, so search can catch up. */
  onWrite: (() => void) | null = null;
  /** The search of this library, made when it is first needed. */
  finder: unknown = null;
  /** Work to end when this library closes, such as open files and threads. */
  readonly closers: (() => void)[] = [];
  /** Outside lookups. Tests replace it with a stand-in. */
  network: Network;

  constructor(
    readonly profile: Profile,
    readonly library: Library,
    readonly sessions: Sessions,
    readonly clock: Clock = { now: () => new Date() },
    private readonly unlock: () => void = () => {},
  ) {
    this.network = networkFor(profile.name, process.env);
    this.openedAt = this.clock.now().getTime();
  }

  get db(): Db {
    return this.library.db;
  }

  /** The trusted local reader. Requests never choose an owner. */
  get ownerId(): string {
    return this.library.ownerId;
  }

  timestamp(): string {
    return this.clock.now().toISOString();
  }

  /**
   * Run one transaction. The caller may confirm a save only after this resolves. Search reads what changed soon after,
   * unless the change holds nothing it could find.
   */
  write<T>(work: (tx: Db) => T, { isSearched = true } = {}): Promise<T> {
    if (this.closing) {
      return Promise.reject(
        new AppError(
          "closing",
          503,
          "Essaynauts is closing or restoring a backup, so this isn’t saved yet. If it closes, open it again.",
        ),
      );
    }
    const running = this.commit(work, isSearched);
    this.pending.add(running);
    const forget = () => void this.pending.delete(running);
    running.then(forget, forget);
    return running;
  }

  /** Refuse new writes and wait for running ones. Returns false, and accepts writes again, if they take too long. */
  async drain(timeout: number): Promise<boolean> {
    this.closing = true;
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), timeout);
    });
    const finished = await Promise.race([Promise.allSettled([...this.pending]).then(() => true), late]);
    clearTimeout(timer);
    if (!finished) this.closing = false;
    return finished;
  }

  private async commit<T>(work: (tx: Db) => T, isSearched: boolean): Promise<T> {
    if (this.faults.hold) await this.faults.hold;
    try {
      const saved = this.db.transaction(
        (tx) => {
          const result = work(tx as unknown as Db);
          if (this.faults.abortWrites) throw Object.assign(new Error("Injected"), { code: "SQLITE_FULL" });
          return result;
        },
        { behavior: "immediate" },
      );
      if (isSearched) this.onWrite?.();
      return saved;
    } catch (error) {
      if (error instanceof AppError) throw error;
      report({ event: "write_failed", code: storageCode(error) });
      throw storageError(error);
    }
  }

  /** Run one backup or restore. A second one is refused rather than queued. */
  async maintain<T>(work: () => Promise<T>): Promise<T> {
    if (this.maintaining || this.closing) {
      throw new AppError(
        "backup_busy",
        409,
        "A backup or restore is already running. Try again in a moment.",
      );
    }
    this.maintaining = true;
    try {
      return await work();
    } finally {
      this.maintaining = false;
    }
  }

  /**
   * Put a checked library in place of this one. `prepare` runs once nothing can be saved here any more. If it fails,
   * this library carries on. After it succeeds the change always finishes, now or at the next start.
   */
  async replace(prepare: () => Promise<void>): Promise<App> {
    if (!(await this.writers.settle(SETTLE_MS))) {
      throw new AppError(
        "unsaved",
        409,
        "You have unsaved text in an essay or form, in this tab or another one. Save or discard it, then restore again.",
      );
    }
    try {
      if (!(await this.drain(DRAIN_MS))) {
        throw new AppError("saving", 409, "Something is still saving. Wait a moment, then restore again.");
      }
      await prepare();
    } catch (error) {
      this.closing = false;
      this.writers.resume();
      throw error;
    }
    // Nothing below waits, so no request can meet a half-changed library.
    let library: Library | undefined;
    try {
      this.end();
      finishRestore(this.profile.root);
      library = openLibrary(this.profile);
      const next = new App(this.profile, library, this.sessions, this.clock, this.unlock);
      next.network = this.network;
      holder.__essaynauts = { status: "ready", app: next, sessions: this.sessions, profile: this.profile };
      report({ event: "library_restored" });
      return next;
    } catch (error) {
      library?.close();
      this.unlock();
      const code = error instanceof LibraryError ? error.code : storageCode(error);
      report({ event: "library_failed", code });
      holder.__essaynauts = {
        status: "failed",
        ...UNFINISHED,
        sessions: this.sessions,
        profile: this.profile,
      };
      throw new AppError(UNFINISHED.code, 503, UNFINISHED.message);
    }
  }

  audit(tx: Db, action: string, objectId: string | null, outcome = "done"): void {
    tx.insert(auditEvent)
      .values({ id: randomUUID(), ownerId: this.ownerId, at: this.timestamp(), action, objectId, outcome })
      .run();
  }

  private end(): void {
    this.onWrite = null;
    for (const work of this.closers.splice(0)) work();
    this.library.close();
  }

  close(): void {
    this.end();
    this.unlock();
  }
}

export type Startup =
  | { status: "ready"; app: App; sessions: Sessions; profile: Profile }
  | {
      status: "failed";
      code: string;
      message: string;
      recoveryCopy?: string;
      sessions: Sessions;
      profile: Profile | null;
    };

export function start(env: Record<string, string | undefined> = process.env): Startup {
  const secret = env.ESSAYNAUTS_CONTROL_SECRET ?? "";
  let profile: Profile | null = null;
  let unlock: (() => void) | undefined;
  try {
    profile = openProfile(env.ESSAYNAUTS_PROFILE, env);
    const sessions = new Sessions(secret, profile.id);
    unlock = lockProfile(profile.root);
    // A restore that was interrupted after its last check finishes here.
    let isRestored: boolean;
    try {
      isRestored = finishRestore(profile.root);
    } catch (error) {
      unlock();
      report({ event: "library_failed", code: storageCode(error) });
      return { status: "failed", ...UNFINISHED, sessions, profile };
    }
    const library = openLibrary(profile);
    const app = new App(profile, library, sessions, undefined, unlock);
    if (isRestored) {
      report({ event: "library_restored" });
      void app.write((tx) => app.audit(tx, "library.restored", null)).catch(() => {});
    }
    report({ event: "library_ready" });
    return { status: "ready", app, sessions, profile };
  } catch (error) {
    unlock?.();
    if (error instanceof LibraryError || error instanceof ProfileError || error instanceof ProfileBusyError) {
      report({ event: "library_failed", code: error.code });
      return {
        status: "failed",
        code: error.code,
        message: error.message,
        recoveryCopy: error instanceof LibraryError ? error.recoveryCopy : undefined,
        sessions: new Sessions(secret, profile?.id ?? "unavailable"),
        profile,
      };
    }
    // A folder that cannot be created or read still deserves a page that explains it.
    const code = storageCode(error);
    report({ event: "library_failed", code });
    return {
      status: "failed",
      code: "data_folder_unavailable",
      message:
        "Essaynauts can’t use its data folder. Check that you have enough disk space and can open the folder.",
      sessions: new Sessions(secret, profile?.id ?? "unavailable"),
      profile,
    };
  }
}

// Next.js bundles routes, pages and the proxy separately, so module state would be duplicated between them.
const holder = globalThis as typeof globalThis & { __essaynauts?: Startup };

export function getStartup(): Startup {
  return (holder.__essaynauts ??= start());
}

/** Try opening the library again after a failed start, for example once space is free. */
export function retryStartup(): Startup {
  if (holder.__essaynauts?.status === "failed") holder.__essaynauts = undefined;
  return getStartup();
}
