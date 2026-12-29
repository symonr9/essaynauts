import "server-only";
import fs from "node:fs";
import path from "node:path";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { writeDurably } from "@/server/platform/profile";
import {
  type AnswersChange,
  type AnswerSettings,
  type KeyedProvider,
  type SavedAnswers,
  savedAnswers,
} from "../shared/answers";

type Change = AnswersChange & Partial<Pick<SavedAnswers, "key" | "ollamaKey">>;

/**
 * Kept beside the library and not in it, so a backup never carries the key, and a restored library never turns
 * answers on.
 */
const fileOf = (app: App) => path.join(app.profile.search, "answers.json");

/**
 * The settings, or an error when another program holds the file just now. Use this before writing them or acting on AI
 * being off. A file that is missing or broken counts as empty, because waiting would not bring it back.
 */
export function readAnswersSurely(app: App): SavedAnswers {
  let text = "";
  try {
    text = fs.readFileSync(fileOf(app), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new AppError(
        "answers_unreadable",
        503,
        "Your AI settings can’t be read right now, so nothing was changed. Try again.",
      );
    }
  }
  try {
    return savedAnswers.parse(JSON.parse(text));
  } catch {
    return savedAnswers.parse({});
  }
}

export function readAnswers(app: App): SavedAnswers {
  try {
    return readAnswersSurely(app);
  } catch {
    return savedAnswers.parse({});
  }
}

export const present = ({ key, ollamaKey, ...rest }: SavedAnswers): AnswerSettings => ({
  ...rest,
  hasKey: key !== null,
  hasOllamaKey: ollamaKey !== null,
});

/** The change that keeps a key, or takes it away with null. A key turns its provider on, and losing it turns it off. */
export function keyChange(app: App, provider: KeyedProvider, key: string | null): Change {
  const kept = provider === "claude" ? { key } : { ollamaKey: key };
  if (key !== null) return { ...kept, provider };
  return readAnswers(app).provider === provider ? { ...kept, provider: "off" } : kept;
}

/** Rises with every change, so an answer that was on its way when the reader changed their mind is dropped. */
const turns = new WeakMap<App, number>();
export const turnOf = (app: App) => turns.get(app) ?? 0;

const essence = ({ designs: { mode }, ...rest }: SavedAnswers) => JSON.stringify({ ...rest, mode });

/**
 * Hold every design before a restore replaces the library. Creatures that waited in the backup would be sent to a model
 * otherwise, now or once the reader turns AI on. Returns a way back for a restore that did not happen.
 */
export function holdDesigns(app: App): () => void {
  // Settings that cannot be read just now stop the restore. Writing over them would lose the key.
  const before = readAnswersSurely(app);
  if (before.designs.paused) return () => {};
  const write = (paused: boolean) =>
    writeDurably(fileOf(app), JSON.stringify({ ...before, designs: { ...before.designs, paused } }), 0o600);
  write(true);
  return () => write(false);
}

export async function saveAnswers(app: App, change: Change) {
  const before = readAnswersSurely(app);
  const next = {
    ...before,
    ...change,
    sorting: { ...before.sorting, ...change.sorting },
    designs: { ...before.designs, ...change.designs },
  };
  // Only this account may read it, where the system has such a rule.
  writeDurably(fileOf(app), JSON.stringify(next), 0o600);
  // How many designs may be made, and when, says nothing about one that is on its way.
  if (essence(before) !== essence(next)) turns.set(app, turnOf(app) + 1);
  const events = [
    ...(next.provider !== before.provider ? [`answers.${next.provider}`] : []),
    ...(next.anecdotes !== before.anecdotes ? [`answers.anecdotes_${next.anecdotes ? "on" : "off"}`] : []),
    ...(next.designs.mode !== before.designs.mode ? [`answers.designs_${next.designs.mode}`] : []),
    ...(next.designs.paused !== before.designs.paused
      ? [`answers.designs_${next.designs.paused ? "paused" : "resumed"}`]
      : []),
    ...[change.key, change.ollamaKey]
      .filter((key) => key !== undefined)
      .map((key) => (key === null ? "answers.key_removed" : "answers.key_set")),
  ];
  if (events.length) await app.write((tx) => events.forEach((event) => app.audit(tx, event, null)));
  return present(next);
}
