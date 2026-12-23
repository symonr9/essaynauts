import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { lockProfile, ProfileBusyError } from "@/server/platform/lock";
import { openProfile, profileRoot } from "@/server/platform/profile";
import { removeTemporaryRoots, temporaryRoot } from "./support/library";

afterEach(removeTemporaryRoots);

describe("LOCAL-03 profile identity", () => {
  const env = { LOCALAPPDATA: path.join(os.tmpdir(), "data"), XDG_DATA_HOME: path.join(os.tmpdir(), "data") };

  it("rejects an unknown name before touching a directory", () => {
    for (const name of [undefined, "", "Personal", "../personal", "prod"]) {
      expect(() => profileRoot(name, env)).toThrow(expect.objectContaining({ code: "unknown_profile" }));
    }
  });

  it("keeps the personal library for the installed application", () => {
    expect(() => profileRoot("personal", env)).toThrow(expect.objectContaining({ code: "wrong_profile" }));
    expect(() => profileRoot("development", { ...env, ESSAYNAUTS_INSTALLED: "1" })).toThrow(
      expect.objectContaining({ code: "wrong_profile" }),
    );
    expect(profileRoot("personal", { ...env, ESSAYNAUTS_INSTALLED: "1" }).root).toContain("library");
  });

  it("gives every profile a separate directory", () => {
    const roots = ["development", "snapshot", "demo", "empty", "large"].map(
      (name) => profileRoot(name, env).root,
    );
    roots.push(profileRoot("personal", { ...env, ESSAYNAUTS_INSTALLED: "1" }).root);
    expect(new Set(roots).size).toBe(roots.length);
    for (const root of roots)
      for (const other of roots) expect(root === other || !root.startsWith(other + path.sep)).toBe(true);
  });

  it("requires a test directory inside the temporary directory", () => {
    for (const root of [
      undefined,
      "relative",
      os.homedir(),
      os.tmpdir(),
      path.join(os.tmpdir(), "..", "x"),
    ]) {
      expect(() => profileRoot("test", { ESSAYNAUTS_TEST_ROOT: root })).toThrow(
        expect.objectContaining({ code: "unsafe_root" }),
      );
    }
  });

  it("refuses a link to another profile and a directory that another profile owns", () => {
    const target = temporaryRoot();
    const first = openProfile("test", { ESSAYNAUTS_TEST_ROOT: target });
    const alias = path.join(temporaryRoot(), "alias");
    fs.symlinkSync(target, alias, "junction");
    expect(() => openProfile("test", { ESSAYNAUTS_TEST_ROOT: alias })).toThrow(
      expect.objectContaining({ code: "unsafe_root" }),
    );
    fs.writeFileSync(path.join(target, "profile.json"), JSON.stringify({ profile: "demo", id: first.id }));
    expect(() => openProfile("test", { ESSAYNAUTS_TEST_ROOT: target })).toThrow(
      expect.objectContaining({ code: "wrong_profile" }),
    );
  });

  it("lets one process hold a profile and releases it on close", () => {
    const root = temporaryRoot();
    const release = lockProfile(root);
    expect(() => lockProfile(root)).toThrow(ProfileBusyError);
    release();
    lockProfile(root)();
  });
});

it("accepts a test root when the temporary directory is written another way", () => {
  // Windows can report a short name such as RUNNER~1. A link gives the same mismatch on every system.
  const base = temporaryRoot();
  const actual = path.join(base, "actual");
  const alias = path.join(base, "alias");
  fs.mkdirSync(path.join(actual, "library"), { recursive: true });
  fs.symlinkSync(actual, alias, "junction");
  const temporary = jest.spyOn(os, "tmpdir").mockReturnValue(alias);
  try {
    const root = path.join(actual, "library");
    expect(profileRoot("test", { ESSAYNAUTS_TEST_ROOT: root }).root).toBe(root);
    expect(() => profileRoot("test", { ESSAYNAUTS_TEST_ROOT: base })).toThrow("temporary directory");
  } finally {
    temporary.mockRestore();
  }
});
