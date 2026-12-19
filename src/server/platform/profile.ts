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
  root: string;
  database: string;
  assets: string;
  caches: string;
  recovery: string;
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
    if (!root || !path.isAbsolute(root) || !isInside(path.resolve(root), path.resolve(os.tmpdir()))) {
      throw new ProfileError(
        "unsafe_root",
        "Test profiles need ESSAYNAUTS_TEST_ROOT inside the temporary directory.",
      );
    }
    return { name: profile, root: path.resolve(root) };
  }
  return { name: profile, root: path.join(applicationData(env), "Essaynauts Development", profile) };
}

/** Create or reopen a profile directory, refusing links and directories that belong to another profile. */
export function openProfile(name: string | undefined, env: Env = process.env): Profile {
  const resolved = profileRoot(name, env);
  fs.mkdirSync(resolved.root, { recursive: true });
  const parent = fs.realpathSync.native(path.dirname(resolved.root));
  const root = fs.realpathSync.native(resolved.root);
  if (!same(root, path.join(parent, path.basename(resolved.root)))) {
    throw new ProfileError("unsafe_root", "The profile directory is a link to another location.");
  }
  const marker = path.join(root, "profile.json");
  const database = path.join(root, "library.sqlite");
  let identity: { profile: ProfileName; id: string };
  if (fs.existsSync(marker)) {
    identity = JSON.parse(fs.readFileSync(marker, "utf8")) as typeof identity;
    if (identity.profile !== resolved.name) {
      throw new ProfileError("wrong_profile", "This directory belongs to a different profile.");
    }
  } else {
    if (fs.existsSync(database)) {
      throw new ProfileError("wrong_profile", "This directory holds a library without its profile marker.");
    }
    identity = { profile: resolved.name, id: randomUUID() };
    fs.writeFileSync(marker, JSON.stringify(identity), { flag: "wx" });
  }
  const profile: Profile = {
    name: resolved.name,
    label: LABELS[resolved.name],
    id: identity.id,
    root,
    database,
    assets: path.join(root, "assets"),
    caches: path.join(root, "caches"),
    recovery: path.join(root, "recovery"),
  };
  for (const directory of [profile.assets, profile.caches, profile.recovery]) {
    fs.mkdirSync(directory, { recursive: true });
  }
  return profile;
}
