// One zone with clock changes, so date tests give the same result on every computer. A test cannot set this itself,
// because Jest gives it a copy of `process.env`.
process.env.TZ = "America/Los_Angeles";

/** @type {import("jest").Config} */
const config = {
  testEnvironment: "node",
  roots: ["<rootDir>/tests/unit"],
  testMatch: ["**/*.test.ts", "**/*.test.tsx"],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
    "^server-only$": "<rootDir>/tests/unit/support/server-only.ts",
  },
  transform: {
    "^.+\\.(m?[jt]sx?)$": ["@swc/jest", { jsc: { transform: { react: { runtime: "automatic" } } } }],
  },
  // The Markdown packages publish only ES modules.
  transformIgnorePatterns: ["/node_modules/(next|better-sqlite3|drizzle-orm)/"],
  // Tests that write whole libraries take up to ten times longer on the Windows runner. A stuck test still ends here.
  testTimeout: 20_000,
  // Fail when a suite is renamed or filtered into an empty run.
  passWithNoTests: false,
  // Name failing tests on the GitHub run page, where the full log needs a sign-in.
  reporters: process.env.GITHUB_ACTIONS ? ["default", ["github-actions", { silent: false }]] : ["default"],
};

export default config;
