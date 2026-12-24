import path from "node:path";
import type { App } from "../../src/server/platform/app";
import { networkFor } from "../../src/server/platform/network";
import { type ProfileName, profileRoot } from "../../src/server/platform/profile";

/**
 * As much of the app as it takes to read who writes and to ask them. It opens no library and writes nothing, so the app
 * itself can stay open.
 */
export function appFor(name: ProfileName, env: Record<string, string | undefined> = process.env): App {
  const { root } = profileRoot(name, name === "personal" ? { ...env, ESSAYNAUTS_INSTALLED: "1" } : env);
  const part = { profile: { name, root, search: path.join(root, "search") }, network: networkFor(name, env) };
  return part as unknown as App;
}
