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
  // Fail when a suite is renamed or filtered into an empty run.
  passWithNoTests: false,
};

export default config;
