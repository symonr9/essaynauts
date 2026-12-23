import { spawnSync } from "node:child_process";
import path from "node:path";

/** Lint source text as if it lived at the given path. Runs the real command because ESLint loads its own modules. */
function lint(filePath: string, code: string): { ruleId: string }[] {
  const eslint = path.resolve("node_modules/eslint/bin/eslint.js");
  const run = spawnSync(process.execPath, [eslint, "--stdin", "--stdin-filename", filePath, "-f", "json"], {
    input: code,
    encoding: "utf8",
  });
  const [result] = JSON.parse(run.stdout) as { messages: { ruleId: string }[] }[];
  return result!.messages.filter(({ ruleId }) => ruleId === "no-restricted-imports");
}

describe("P1A-002 module boundaries", () => {
  it.each([
    ["a screen", "src/features/settings/client/example.tsx", 'import "@/server/db/library";'],
    ["a shared rule", "src/features/settings/shared/example.ts", 'import "better-sqlite3";'],
    ["a page", "src/app/example.tsx", 'import "drizzle-orm";'],
    ["a shared control", "src/ui/example.ts", 'import "@/features/settings/shared/settings";'],
  ])("stops %s from importing across its boundary", (_, file, code) => {
    expect(lint(file, code)).toHaveLength(1);
  });

  it("allows a server adapter to open storage", () => {
    expect(lint("src/features/settings/server/example.ts", 'import "@/server/db/schema";')).toEqual([]);
  });
});

jest.setTimeout(60_000);
