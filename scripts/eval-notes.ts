// Score how well a model sorts made-up notes. It uses the provider and key chosen in a profile's Settings.
// Usage: npm run eval:notes -- [--profile development] [--runs 3] [--only id,id] [--aside] [--show]
import { parseArgs } from "node:util";
import { askModel } from "../src/features/answers/server/providers";
import { readAnswers } from "../src/features/answers/server/settings";
import { INSTRUCTIONS, sortWith } from "../src/features/note-import/server/sort";
import type { Sorting } from "../src/features/note-import/shared/sorting";
import { AppError } from "../src/server/errors";
import type { App } from "../src/server/platform/app";
import { networkFor } from "../src/server/platform/network";
import { PROFILE_NAMES, type ProfileName, profileRoot } from "../src/server/platform/profile";
import { type EvalNote, NOTES } from "../tests/evals/notes";
import { add, emptyScore, keyOf, type Measure, MEASURES, score } from "../tests/evals/score";

const { values } = parseArgs({
  options: {
    profile: { type: "string", default: "development" },
    runs: { type: "string", default: "3" },
    only: { type: "string" },
    aside: { type: "boolean", default: false },
    show: { type: "boolean", default: false },
  },
});
/** Codes that another note would meet too, so going on only costs time or money. */
const ENDS = /_(?:off|key|credit|busy|limit|offline|model)$/;

async function main() {
  const name = PROFILE_NAMES.find((one) => one === values.profile) as ProfileName | undefined;
  const runs = Number(values.runs);
  if (!name || !Number.isInteger(runs) || runs < 1 || runs > 10) {
    throw new Error(`Choose 1 to 10 runs and one of these profiles: ${PROFILE_NAMES.join(", ")}.`);
  }
  const only = values.only?.split(",");
  const notes = NOTES.filter((note) => (only ? only.includes(note.id) : values.aside || !note.aside));
  if (!notes.length) throw new Error("No note has that name.");
  // Reading the settings needs no library, so the app can stay open.
  const env = name === "personal" ? { ...process.env, ESSAYNAUTS_INSTALLED: "1" } : process.env;
  const app = { profile: profileRoot(name, env), network: networkFor(name, {}) } as unknown as App;
  const settings = readAnswers(app);

  const total = emptyScore();
  const usage = { input: 0, output: 0 };
  let [by, asked, same] = ["nobody", 0, 0];
  const began = performance.now();
  const sortOnce = async (note: EvalNote): Promise<Sorting | null> => {
    const key = keyOf(note);
    let reply: Sorting | null = null;
    try {
      const sorted = await sortWith(
        (task) => askModel(app, settings, task, AbortSignal.timeout(600_000)),
        key.input,
      );
      reply = sorted.sorting;
      by = sorted.by;
      asked += sorted.tries;
      usage.input += sorted.usage.input;
      usage.output += sorted.usage.output;
    } catch (error) {
      if (!(error instanceof AppError) || ENDS.test(error.code)) throw error;
      console.log(`${note.id}: ${error.message}`);
    }
    const result = score(key, reply);
    add(total, result);
    const lost = (Object.keys(result) as Measure[]).filter((one) => result[one].hit < result[one].of);
    if (lost.length) console.log(`${note.id}: ${lost.map((one) => MEASURES[one].label).join("; ")}`);
    if (lost.length && values.show) console.log(JSON.stringify(reply, null, 1));
    return reply;
  };
  for (const note of notes) {
    const shapes = new Set<string>();
    for (let run = 0; run < runs; run++) {
      const reply = await sortOnce(note);
      shapes.add(
        JSON.stringify(reply?.notes.map(({ kind, start, end, speaker }) => [kind, start, end, speaker])),
      );
    }
    if (shapes.size === 1) same++;
  }

  const percent = (hit: number, of: number) => (of ? `${Math.floor((100 * hit) / of)}%` : "–");
  console.log(`\n${by}, instructions ${INSTRUCTIONS}, ${notes.length} notes, ${runs} runs\n`);
  console.log("| Measure | Result | Bar | Met |\n| --- | --- | --- | --- |");
  let isGood = true;
  for (const one of Object.keys(MEASURES) as Measure[]) {
    const { hit, of } = total[one];
    const { label, bar } = MEASURES[one];
    const isMet = of === 0 || hit / of >= bar;
    isGood &&= isMet;
    console.log(
      `| ${label} | ${percent(hit, of)} (${hit} of ${of}) | ${percent(bar, 1)} | ${isMet ? "yes" : "NO"} |`,
    );
  }
  console.log(
    `| The same Notes in every run | ${percent(same, notes.length)} | 90% | ${same / notes.length >= 0.9 ? "yes" : "NO"} |`,
  );
  isGood &&= same / notes.length >= 0.9;
  const seconds = Math.round((performance.now() - began) / 1000);
  console.log(`\n${asked} usable tries, ${usage.input} tokens in, ${usage.output} out, ${seconds} seconds.`);
  if (!isGood) process.exitCode = 1;
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
