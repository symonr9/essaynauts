// Score how well a model sorts made-up notes. It uses the provider and key chosen in a profile's Settings.
// Usage: npm run eval:notes -- [--profile development] [--runs 3] [--only id,id] [--aside] [--show]
import { parseArgs } from "node:util";
import { askModel } from "../src/features/answers/server/providers";
import { readAnswers } from "../src/features/answers/server/settings";
import { INSTRUCTIONS, sortWith } from "../src/features/note-import/server/sort";
import type { Sorting } from "../src/features/note-import/shared/sorting";
import { AppError } from "../src/server/errors";
import { PROFILE_NAMES, type ProfileName } from "../src/server/platform/profile";
import { appFor } from "../tests/evals/app";
import { type EvalNote, NOTES } from "../tests/evals/notes";
import { add, emptyScore, keyOf, type Measure, MEASURES, otherTags, score } from "../tests/evals/score";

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

/** Naming the author says the same as naming nobody. */
function saidBy(reply: Sorting, { work, speaker }: Sorting["notes"][number]) {
  const author = reply.works.find(({ title }) => title.line === work)?.author?.text;
  return speaker && speaker.text !== author ? speaker.text : null;
}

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
  const app = appFor(name);
  const settings = readAnswers(app);

  const total = emptyScore();
  const usage = { input: 0, output: 0 };
  /** Another model of the same provider can step in, so there can be several. */
  const by = new Set<string>();
  let [asked, same, done] = [0, 0, 0];
  let stopped: string | null = null;
  const began = performance.now();
  const sortOnce = async (note: EvalNote): Promise<Sorting | null> => {
    const key = keyOf(note);
    let reply: Sorting | null = null;
    try {
      const sorted = await sortWith(async (task) => {
        const answer = await askModel(app, settings, task, AbortSignal.timeout(600_000));
        // Counted here, because a reply that is refused costs as much.
        asked++;
        usage.input += answer.usage?.input ?? 0;
        usage.output += answer.usage?.output ?? 0;
        return answer;
      }, key.input);
      reply = sorted.sorting;
      by.add(sorted.by);
      const others = otherTags(key, reply);
      if (others.length) console.log(`${note.id}: other tags to judge: ${others.join(", ")}`);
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
  try {
    for (const note of notes) {
      const shapes = new Set<string>();
      for (let run = 0; run < runs; run++) {
        const reply = await sortOnce(note);
        shapes.add(
          reply
            ? JSON.stringify(reply.notes.map((one) => [one.kind, one.start, one.end, saidBy(reply, one)]))
            : "nothing",
        );
      }
      if (shapes.size === 1 && !shapes.has("nothing")) same++;
      done++;
    }
  } catch (error) {
    // What was paid for so far is still worth a table.
    if (!done) throw error;
    stopped = (error as Error).message;
  }

  const met = (isMet: boolean | null) => (isMet === null ? "not measured" : isMet ? "yes" : "NO");
  const percent = (hit: number, of: number) => (of ? `${Math.floor((100 * hit) / of)}%` : "–");
  console.log(
    `\n${[...by].join(" and ") || "nobody"}, instructions ${INSTRUCTIONS}, ${done} of ${notes.length} notes, ${runs} runs\n`,
  );
  console.log("| Measure | Result | Bar | Met |\n| --- | --- | --- | --- |");
  let isGood = true;
  const isSteady = runs > 1 ? same / done >= 0.9 : null;
  for (const one of Object.keys(MEASURES) as Measure[]) {
    const { hit, of } = total[one];
    const { label, bar } = MEASURES[one];
    const isMet = of === 0 ? null : hit / of >= bar;
    isGood &&= isMet !== false;
    console.log(`| ${label} | ${percent(hit, of)} (${hit} of ${of}) | ${percent(bar, 1)} | ${met(isMet)} |`);
  }
  console.log(
    `| The same Notes in every run | ${percent(same, runs > 1 ? done : 0)} | 90% | ${met(isSteady)} |`,
  );
  isGood &&= isSteady !== false;
  const seconds = Math.round((performance.now() - began) / 1000);
  console.log(`\n${asked} replies, ${usage.input} tokens in, ${usage.output} out, ${seconds} seconds.`);
  if (stopped) console.log(`\nIncomplete, because asking stopped early: ${stopped}`);
  if (!isGood || stopped) process.exitCode = 1;
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
