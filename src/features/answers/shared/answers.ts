import { z } from "zod";
import { DEFAULT_IMPORT, importChange, importRules } from "@/features/note-import/shared/import";
import { type Found, MAX_ASKED, searchInput } from "@/features/search/shared/search";

export const PROVIDERS = ["off", "claude", "ollama-cloud", "ollama"] as const;
export type ProviderName = (typeof PROVIDERS)[number];
const LABELS: Record<ProviderName, string> = {
  off: "Off",
  claude: "Claude",
  "ollama-cloud": "Ollama Cloud",
  ollama: "Ollama",
};
export const providerLabel = (name: ProviderName) => LABELS[name];

/** Providers that need a key of the reader's own. */
export const keyedProvider = z.enum(["claude", "ollama-cloud"]);
export type KeyedProvider = z.infer<typeof keyedProvider>;

/** Claude models the reader can choose, most capable first. */
export const CLAUDE_MODELS = [
  {
    value: "claude-opus-5-5",
    label: "Opus 5.5",
    hint: "Best quality. $4 in and $20 out per million tokens.",
  },
  {
    value: "claude-sonnet-5-5",
    label: "Sonnet 5.5",
    hint: "A good balance of speed and quality. $2 in and $10 out per million tokens.",
  },
  {
    value: "claude-haiku-5-5",
    label: "Haiku 5.5",
    hint: "Fastest and cheapest. $0.10 in and $0.50 out per million tokens.",
  },
] as const;
const claudeModel = z.enum(["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"]);
export type ClaudeModel = z.infer<typeof claudeModel>;
const ollamaModel = z.string().trim().max(200);

/** Whether a model designs new planets, Flora and Fauna. Presets are the built-in designs. */
export const DESIGN_MODES = ["dynamic", "preset"] as const;
/** Twenty is a guess until the cost of a design has been measured with real keys. */
export const HOURLY = { least: 1, most: 100, usual: 20 };
const designs = z.strictObject({
  mode: z.enum(DESIGN_MODES),
  /** The most requests in any hour, counting retries and failures. Null when the reader wants no limit. */
  hourly: z.int().min(HOURLY.least).max(HOURLY.most).nullable(),
  paused: z.boolean(),
});
const DEFAULT_DESIGNS = { mode: "dynamic" as const, hourly: HOURLY.usual, paused: false };

export const answersChange = z.strictObject({
  provider: z.enum(PROVIDERS).optional(),
  claudeModel: claudeModel.optional(),
  ollamaModel: ollamaModel.optional(),
  ollamaCloudModel: ollamaModel.optional(),
  /** Whether Anecdotes may be used. They are left out until the reader says so. */
  anecdotes: z.boolean().optional(),
  /** How pasted notes are sorted. */
  sorting: importChange.optional(),
  designs: designs.partial().optional(),
});
export type AnswersChange = z.infer<typeof answersChange>;

const savedKey = z.string().max(500).nullable().catch(null);
/** What is kept on this computer, apart from the library. The keys never leave the server again. */
export const savedAnswers = z.object({
  provider: z.enum(PROVIDERS).catch("off"),
  claudeModel: claudeModel.catch("claude-opus-5-5"),
  ollamaModel: ollamaModel.catch(""),
  ollamaCloudModel: ollamaModel.catch(""),
  anecdotes: z.boolean().catch(false),
  sorting: importRules.catch(DEFAULT_IMPORT),
  designs: designs.catch(DEFAULT_DESIGNS),
  /** For Claude. */
  key: savedKey,
  ollamaKey: savedKey,
});
export type SavedAnswers = z.infer<typeof savedAnswers>;

export const keyInput = z.strictObject({
  // Header values may hold only printable characters.
  key: z
    .string()
    .trim()
    .regex(/^[\x21-\x7e]{20,500}$/, "Paste the whole key."),
});

export interface AnswerSettings extends Omit<SavedAnswers, "key" | "ollamaKey"> {
  hasKey: boolean;
  hasOllamaKey: boolean;
}
export const hasKeyFor = (settings: AnswerSettings, provider: KeyedProvider) =>
  provider === "claude" ? settings.hasKey : settings.hasOllamaKey;

/** The model that is chosen now, by name. Empty while none is. */
export function modelLabel(settings: AnswerSettings): string {
  const { provider, claudeModel, ollamaModel, ollamaCloudModel } = settings;
  if (provider === "off") return "";
  if (provider === "claude") {
    return `Claude ${CLAUDE_MODELS.find(({ value }) => value === claudeModel)!.label}`;
  }
  const model = provider === "ollama" ? ollamaModel : ollamaCloudModel;
  return model && `${model} (${providerLabel(provider)})`;
}

/** Whether something can be written now. */
export function canAnswer(settings: AnswerSettings): boolean {
  switch (settings.provider) {
    case "off":
      return false;
    case "claude":
      return settings.hasKey;
    case "ollama-cloud":
      return settings.hasOllamaKey && settings.ollamaCloudModel !== "";
    case "ollama":
      return settings.ollamaModel !== "";
  }
}

/** Whether a new planet or discovery waits for a model instead of taking a preset. */
export const isDynamic = (settings: AnswerSettings) =>
  settings.designs.mode === "dynamic" && canAnswer(settings);

const id = z.string().min(1).max(64);
export const askInput = z.strictObject({
  question: z.string().trim().min(3, "Your question is too short. Add a few more words.").max(MAX_ASKED),
  book: id.nullable().default(null),
  /** How and where the reader was searching, so the answer reads what they see. */
  style: searchInput.shape.style,
  place: searchInput.shape.place,
});
export type AskInput = z.output<typeof askInput>;
export const questionInput = z.strictObject({
  passage: z.string().trim().min(3).max(MAX_ASKED),
  essay: id.nullable().default(null),
  /** The Note the passage was taken from. */
  note: id.nullable().default(null),
});

/* What a model must send back. Each has a schema and an example in docs/ai. Anything else is refused. */

const refs = z
  .array(z.string().regex(/^source_[1-9][0-9]*$/))
  .min(1)
  .max(4)
  .refine((list) => new Set(list).size === list.length);
const line = (most: number) => z.string().trim().min(1).max(most);

export const groundedAnswer = z.strictObject({
  points: z.array(z.strictObject({ text: line(900), evidenceRefs: refs })).max(6),
  missing: z.string().trim().max(500).nullable(),
});
export type GroundedAnswer = z.infer<typeof groundedAnswer>;

export const groundedQuestion = z.strictObject({
  question: line(300),
  connection: line(600),
  evidenceRefs: refs,
});
export type GroundedQuestion = z.infer<typeof groundedQuestion>;

const names = z.array(line(60)).max(12);
export const bookResearch = z.strictObject({
  known: z.boolean(),
  settings: names,
  objects: names,
  themes: names,
});
export type BookResearch = z.infer<typeof bookResearch>;

export interface Usage {
  input: number;
  output: number;
}
export interface Answer {
  points: { text: string; sources: number[] }[];
  /** What the passages do not say. */
  missing: string | null;
  /** Every passage that was sent, in the order the points count them. */
  passages: Found[];
  by: string;
  usage: Usage | null;
}
/** How far a summary is. No step holds anything a model wrote, because that is checked first. */
export type AskStep = { at: "found"; passages: Found["root"][] } | { at: "reading" } | { at: "checking" };
export interface Suggestion {
  question: string;
  connection: string;
  passages: Found[];
  by: string;
}
