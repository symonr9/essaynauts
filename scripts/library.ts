// Manage development profiles: seed, reset or copy the personal library into the private snapshot.
// Usage: npm run profile -- <seed|reset> <profile>   or   npm run dev:clone-library [-- --replace]
import { createInterface } from "node:readline/promises";
import { openLibrary } from "../src/server/db/library";
import { resetProfile, seed } from "../src/server/fixtures/fixtures";
import { App } from "../src/server/platform/app";
import { lockProfile } from "../src/server/platform/lock";
import { openProfile, profileRoot } from "../src/server/platform/profile";
import { Sessions } from "../src/server/platform/session";
import { cloneLibrary } from "../src/server/snapshot/clone";

async function confirm(question: string): Promise<boolean> {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await terminal.question(`${question} Type yes to continue: `);
  terminal.close();
  return answer.trim().toLowerCase() === "yes";
}

async function main([command, argument]: string[]): Promise<void> {
  if (command === "clone") {
    const replace = argument === "--replace";
    if (!(await confirm("Copy your personal library into a private snapshot on this device?"))) {
      console.log("Cancelled. Nothing was copied.");
      return;
    }
    if (replace && !(await confirm("Replace the existing snapshot and any edits made in it?"))) {
      console.log("Cancelled. The earlier snapshot was kept.");
      return;
    }
    const result = await cloneLibrary({
      source: profileRoot("personal", { ...process.env, ESSAYNAUTS_INSTALLED: "1" }).root,
      destination: profileRoot("snapshot").root,
      replace,
    });
    console.log(`Snapshot verified with ${result.assets} files. Start it with npm run dev:snapshot.`);
    return;
  }
  if (command === "reset" && argument) {
    resetProfile(argument);
    console.log(`The ${argument} profile is empty.`);
    return;
  }
  if (command === "seed" && argument) {
    const profile = openProfile(argument);
    const unlock = lockProfile(profile.root);
    const app = new App(
      profile,
      openLibrary(profile),
      new Sessions("x".repeat(32), profile.id),
      undefined,
      unlock,
    );
    console.log(
      (await seed(app)) ? `Seeded the ${argument} profile.` : `The ${argument} profile needs no seed.`,
    );
    app.close();
    return;
  }
  throw new Error("Use seed, reset or clone.");
}

main(process.argv.slice(2)).catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
