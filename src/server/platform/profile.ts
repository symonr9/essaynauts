import "server-only";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const PROFILE_NAMES = [
  "personal",
  "development",
  "snapshot",
  "demo",
  "empty",
  "large",
  "test",
] as const;
export type ProfileName = (typeof PROFILE_NAMES)[number];

const LABELS: Record<ProfileName, string | null> = {
  personal: null,
  development: "Development",
  snapshot: "Personal snapshot",
  demo: "Demo",
  empty: "Empty",
  large: "Large library",
  test: "Test",
};

export interface Profile {
  name: ProfileName;
  /** Shown in the interface. The installed library has no label. */
  label: string | null;
  /** Stable identity of this data directory. It names the session cookie, so ports alone never separate profiles. */
  id: string;
  /** Written into the library file so it can be recognized without its marker. */
  stamp: number;
  root: string;
  database: string;
  assets: string;
  caches: string;
  recovery: string;
  /** What search made or downloaded, and how answers are set up. Never part of a backup. */
  search: string;
}

export class ProfileError extends Error {
  constructor(
    readonly code: "unknown_profile" | "unsafe_root" | "wrong_profile" | "library_missing",
    message: string,
  ) {
    super(message);
    this.name = "ProfileError";
  }
}

type Env = Record<string, string | undefined>;

function applicationData(env: Env): string {
  if (process.platform === "win32" && env.LOCALAPPDATA) return env.LOCALAPPDATA;
  return env.XDG_DATA_HOME ?? path.join(os.homedir(), ".local", "share");
}

const same = (a: string, b: string) =>
  process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;

export function isInside(child: string, parent: string): boolean {
  const relative = path.relative(parent, child);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

/** Where a profile lives. Pure, so an unknown or unsafe name fails before any file is touched. */
export function profileRoot(
  name: string | undefined,
  env: Env = process.env,
): { name: ProfileName; root: string } {
  if (!name || !PROFILE_NAMES.includes(name as ProfileName)) {
    throw new ProfileError("unknown_profile", "Unknown profile. Choose one of the documented profile names.");
  }
  const profile = name as ProfileName;
  const installed = env.ESSAYNAUTS_INSTALLED === "1";
  if (installed !== (profile === "personal")) {
    throw new ProfileError("wrong_profile", "Only the installed application can open the personal library.");
  }
  if (profile === "personal") {
    const override = env.ESSAYNAUTS_DATA_ROOT;
    if (override && !path.isAbsolute(override)) {
      throw new ProfileError("unsafe_root", "The data directory must be an absolute path.");
    }
    return { name: profile, root: override ?? path.join(applicationData(env), "Essaynauts", "library") };
  }
  if (profile === "test") {
    const root = env.ESSAYNAUTS_TEST_ROOT;
    // Windows may report a short form of this path, so accept its full form too.
    const temporary = [path.resolve(os.tmpdir()), fs.realpathSync.native(os.tmpdir())];
    if (
      !root ||
      !path.isAbsolute(root) ||
      !temporary.some((directory) => isInside(path.resolve(root), directory))
    ) {
      throw new ProfileError(
        "unsafe_root",
        "Test profiles need ESSAYNAUTS_TEST_ROOT inside the temporary directory.",
      );
    }
    return { name: profile, root: path.resolve(root) };
  }
  return { name: profile, root: path.join(applicationData(env), "Essaynauts Development", profile) };
}

/** Marks a backup file, so one can never be opened as a library by mistake. */
export const BACKUP_STAMP = 0x45534eb0;

/** SQLite keeps one application number in the file header. "ESN" followed by the profile's position. */
export const profileStamp = (name: ProfileName): number => 0x45534e00 + PROFILE_NAMES.indexOf(name);

export function readStamp(database: string): number {
  const header = Buffer.alloc(4);
  const file = fs.openSync(database, "r");
  try {
    fs.readSync(file, header, 0, 4, 68);
  } finally {
    fs.closeSync(file);
  }
  return header.readUInt32BE();
}

/** Replace a small file in one step, after its bytes have reached the disk. */
export function writeDurably(target: string, text: string, mode = 0o666): void {
  const partial = `${target}.partial`;
  const file = fs.openSync(partial, "w", mode);
  try {
    fs.writeSync(file, text);
    fs.fsyncSync(file);
  } finally {
    fs.closeSync(file);
  }
  fs.renameSync(partial, target);
}

function readMarker(marker: string): { profile: ProfileName; id: string } | null {
  try {
    const value = JSON.parse(fs.readFileSync(marker, "utf8")) as { profile?: ProfileName; id?: unknown };
    return value.profile && typeof value.id === "string" ? { profile: value.profile, id: value.id } : null;
  } catch (error) {
    if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/** Create or reopen a profile directory, refusing links and directories that belong to another profile. */
export function openProfile(name: string | undefined, env: Env = process.env): Profile {
  const resolved = profileRoot(name, env);
  // Only a clone may create this folder. An empty one would look like a snapshot to the next clone.
  if (resolved.name === "snapshot" && !fs.existsSync(path.join(resolved.root, "library.sqlite"))) {
    throw new ProfileError(
      "library_missing",
      "There is no private snapshot yet. Create one with npm run dev:clone-library.",
    );
  }
  fs.mkdirSync(resolved.root, { recursive: true });
  const parent = fs.realpathSync.native(path.dirname(resolved.root));
  const root = fs.realpathSync.native(resolved.root);
  if (!same(root, path.join(parent, path.basename(resolved.root)))) {
    throw new ProfileError("unsafe_root", "The profile directory is a link to another location.");
  }
  const marker = path.join(root, "profile.json");
  const database = path.join(root, "library.sqlite");
  let identity = readMarker(marker);
  if (identity) {
    if (identity.profile !== resolved.name) {
      throw new ProfileError("wrong_profile", "This directory belongs to a different profile.");
    }
  } else {
    // The library carries its own stamp, so a lost or half-written marker can be rebuilt.
    if (fs.existsSync(database) && readStamp(database) !== profileStamp(resolved.name)) {
      throw new ProfileError("wrong_profile", "This directory holds a library from another profile.");
    }
    identity = { profile: resolved.name, id: randomUUID() };
    writeDurably(marker, JSON.stringify(identity));
  }
  const profile: Profile = {
    name: resolved.name,
    label: LABELS[resolved.name],
    id: identity.id,
    stamp: profileStamp(resolved.name),
    root,
    database,
    assets: path.join(root, "assets"),
    caches: path.join(root, "caches"),
    recovery: path.join(root, "recovery"),
    search: path.join(root, "search"),
  };
  for (const directory of [profile.assets, profile.caches, profile.recovery, profile.search]) {
    fs.mkdirSync(directory, { recursive: true });
    if (!same(fs.realpathSync.native(directory), directory)) {
      throw new ProfileError("unsafe_root", "A folder inside the profile is a link to another location.");
    }
  }
  return profile;
}
