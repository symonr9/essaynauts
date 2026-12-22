import "server-only";
import fs from "node:fs";
import path from "node:path";
import type { App } from "@/server/platform/app";
import { writeDurably } from "@/server/platform/profile";
import { type AnswersChange, type AnswerSettings, type SavedAnswers, savedAnswers } from "../shared/answers";

/**
 * Kept beside the library and not in it, so a backup never carries the key, and a restored library never turns
 * answers on.
 */
const fileOf = (app: App) => path.join(app.profile.search, "answers.json");

export function readAnswers(app: App): SavedAnswers {
  try {
    return savedAnswers.parse(JSON.parse(fs.readFileSync(fileOf(app), "utf8")));
  } catch {
    return savedAnswers.parse({});
  }
}

export const present = ({ key, ...rest }: SavedAnswers): AnswerSettings => ({
  ...rest,
  hasKey: key !== null,
});

/** Rises with every change, so an answer that was on its way when the reader changed their mind is dropped. */
const turns = new WeakMap<App, number>();
export const turnOf = (app: App) => turns.get(app) ?? 0;

export async function saveAnswers(app: App, change: AnswersChange & { key?: string | null }) {
  const before = readAnswers(app);
  const next = { ...before, ...change };
  // Only this account may read it, where the system has such a rule.
  writeDurably(fileOf(app), JSON.stringify(next), 0o600);
  turns.set(app, turnOf(app) + 1);
  const events = [
    ...(next.provider !== before.provider ? [`answers.${next.provider}`] : []),
    ...(next.anecdotes !== before.anecdotes ? [`answers.anecdotes_${next.anecdotes ? "on" : "off"}`] : []),
    ...(change.key !== undefined ? [change.key === null ? "answers.key_removed" : "answers.key_set"] : []),
  ];
  if (events.length) await app.write((tx) => events.forEach((event) => app.audit(tx, event, null)));
  return present(next);
}
