// Build three versions of the test installer and check them on this computer.
import { spawnSync } from "node:child_process";

// PowerShell 7 hands its module folders to child processes. Windows PowerShell cannot load them, so drop the list.
const env = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => name.toLowerCase() !== "psmodulepath"),
);
const run = (...args) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, args, { encoding: "utf8", env });
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  if (status === 0) return;
  if (process.env.GITHUB_ACTIONS) {
    // Show the reason on the run page, where the full log needs a sign-in. Everything here is synthetic.
    const reason = `${stdout}\n${stderr}`.trim().slice(-2500);
    console.log(`::error title=${args[0]}::${reason.replaceAll("%", "%25").replace(/\r?\n/g, "%0A")}`);
  }
  process.exit(status ?? 1);
};
const versions = ["0.1.0", "0.1.1", "9.9.9"];
for (const version of versions) run("packaging/windows/build.mjs", "--test", "--version", version);
run(
  "packaging/windows/verify.mjs",
  ...versions.map((version) => `dist/Essaynauts-Test-Setup-${version}.exe`),
);
