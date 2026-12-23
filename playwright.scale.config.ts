import { defineConfig, devices } from "@playwright/test";

/** One worker, so nothing else on this device competes with the measurements more than it has to. */
export default defineConfig({
  testDir: "tests/scale",
  workers: 1,
  timeout: 45 * 60_000,
  expect: { timeout: 60_000 },
  reporter: "list",
  use: { ...devices["Desktop Chrome"], actionTimeout: 60_000, navigationTimeout: 60_000 },
});
