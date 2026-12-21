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
import { Writers } from "./writers";

export interface Clock {
  now(): Date;
}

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

  /** Run one transaction. The caller may confirm a save only after this resolves. */
  write<T>(work: (tx: Db) => T): Promise<T> {
    if (this.closing) {
      return Promise.reject(
        new AppError("closing", 503, "Essaynauts is closing. Open it again from its shortcut to save this."),
      );
    }
    const running = this.commit(work);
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

  private async commit<T>(work: (tx: Db) => T): Promise<T> {
    if (this.faults.hold) await this.faults.hold;
    try {
      return this.db.transaction(
        (tx) => {
          const result = work(tx as unknown as Db);
          if (this.faults.abortWrites) throw Object.assign(new Error("Injected"), { code: "SQLITE_FULL" });
          return result;
        },
        { behavior: "immediate" },
      );
    } catch (error) {
      if (error instanceof AppError) throw error;
      report({ event: "write_failed", code: storageCode(error) });
      throw storageError(error);
    }
  }

  audit(tx: Db, action: string, objectId: string | null, outcome = "done"): void {
    tx.insert(auditEvent)
      .values({ id: randomUUID(), ownerId: this.ownerId, at: this.timestamp(), action, objectId, outcome })
      .run();
  }

  close(): void {
    this.library.close();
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
    const library = openLibrary(profile);
    const app = new App(profile, library, sessions, undefined, unlock);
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
        "Essaynauts could not use its data folder. Check that the disk has space and that you can open the folder.",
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
