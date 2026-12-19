// Run every application check in order and stop at the first failure. Repository checks stay separate.
import { spawnSync } from "node:child_process";

const steps = ["format:check", "lint", "typecheck", "test", "build", "test:browser"];
const times = [];
for (const name of steps) {
  const began = Date.now();
  console.log(`\n> ${name}`);
  // npm sets npm_execpath, so this works without a shell on every platform.
  const result = spawnSync(process.execPath, [process.env.npm_execpath, "run", "--silent", name], {
    stdio: "inherit",
  });
  times.push(`${name} ${Math.round((Date.now() - began) / 1000)}s`);
  if (result.status !== 0) {
    console.error(`\n${name} failed. Later checks did not run.`);
    process.exit(result.status || 1);
  }
}
console.log(`\nAll checks passed: ${times.join(", ")}.`);
