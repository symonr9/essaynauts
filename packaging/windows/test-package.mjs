// Build three versions of the test installer and check them on this computer.
import { spawnSync } from "node:child_process";

const run = (...args) => {
  const { status } = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
};
const versions = ["0.1.0", "0.1.1", "9.9.9"];
for (const version of versions) run("packaging/windows/build.mjs", "--test", "--version", version);
run(
  "packaging/windows/verify.mjs",
  ...versions.map((version) => `dist/Essaynauts-Test-Setup-${version}.exe`),
);
