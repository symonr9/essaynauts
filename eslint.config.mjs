import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const SERVER_IMPORTS = {
  group: ["@/server/*", "**/server/*", "better-sqlite3", "drizzle-orm*", "node:*", "@/features/*/server/*"],
  message: "Browser code cannot open storage. Call the HTTP API through src/ui/api.ts.",
};

const config = [
  { ignores: [".next*/**", "dist/**", "brainstorming/**", "prototype/**", ".agents/**", "next-env.d.ts"] },
  ...next,
  ...typescript,
  { files: ["**/*.cjs"], rules: { "@typescript-eslint/no-require-imports": "off" } },
  {
    files: ["src/**/*.tsx", "src/ui/**", "src/features/*/client/**", "src/features/*/shared/**"],
    ignores: ["src/app/layout.tsx"],
    rules: { "no-restricted-imports": ["error", { patterns: [SERVER_IMPORTS] }] },
  },
  {
    files: ["src/ui/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            SERVER_IMPORTS,
            { group: ["@/features/*"], message: "Shared controls must not depend on feature rules." },
          ],
        },
      ],
    },
  },
  { files: ["scripts/**", "*.mjs"], rules: { "@typescript-eslint/no-require-imports": "off" } },
];

export default config;
