// Start a development or production server for one profile and print a one-time link.
// Usage: node scripts/start.mjs <dev|prod> <profile> [--port N]
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { controlClient, portFree, waitReady } from "./lib.mjs";
import { writeWords } from "./words.mjs";

const PORTS = { development: 3210, snapshot: 3211, demo: 3212, empty: 3213, large: 3214, test: 3215 };
const [mode, profile, flag, value] = process.argv.slice(2);
if (!["dev", "prod"].includes(mode) || !(profile in PORTS)) {
  console.error(
    `Choose dev or prod and one of: ${Object.keys(PORTS).join(", ")}. The personal library needs the installed app.`,
  );
  process.exit(2);
}
const port = flag === "--port" ? Number(value) : PORTS[profile];
if (!(await portFree(port))) {
  console.error(`Port ${port} is in use. Stop the other server or pass --port with a free number.`);
  process.exit(1);
}
/** Prepare synthetic data before the server takes the profile lock. */
const prepare = (command) => {
  const tsx = path.resolve("node_modules/tsx/dist/cli.mjs");
  const run = spawnSync(
    process.execPath,
    [tsx, "--conditions=react-server", "scripts/library.ts", command, profile],
    {
      stdio: "inherit",
      env: { ...process.env, ESSAYNAUTS_INSTALLED: "" },
    },
  );
  if (run.status !== 0) process.exit(run.status ?? 1);
};
if (mode === "dev" && !["thesaurus.txt", "keywords.txt"].every((file) => existsSync(`words/${file}`)))
  writeWords("words");
if (profile === "empty") prepare("reset");
if (["demo", "large", "test"].includes(profile)) prepare("seed");
const secret = process.env.ESSAYNAUTS_CONTROL_SECRET ?? randomBytes(32).toString("hex");
const command =
  mode === "dev"
    ? [
        path.resolve("node_modules/next/dist/bin/next"),
        "dev",
        "--hostname",
        "127.0.0.1",
        "--port",
        String(port),
      ]
    : [path.resolve("dist/app/start.cjs")];
const child = spawn(process.execPath, command, {
  stdio: "inherit",
  env: {
    ...process.env,
    HOSTNAME: "127.0.0.1",
    PORT: String(port),
    NEXT_TELEMETRY_DISABLED: "1",
    ESSAYNAUTS_PROFILE: profile,
    ESSAYNAUTS_INSTALLED: "",
    ESSAYNAUTS_CONTROL_SECRET: secret,
  },
});
let running = true;
child.on("exit", (code) => {
  running = false;
  process.exit(code ?? 1);
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
const client = controlClient(secret, port);
const ready = await waitReady(client, () => running);
console.log(`\n${ready.profile} profile: ${ready.status}${ready.code ? ` (${ready.code})` : ""}`);
console.log(`Open http://127.0.0.1:${port}/open?ticket=${client.ticket()}`);
console.log(
  "The link works once and expires in a minute. Press Enter for a new one. Press Ctrl+C to stop.\n",
);
process.stdin.on("data", () => console.log(`http://127.0.0.1:${port}/open?ticket=${client.ticket()}`));
