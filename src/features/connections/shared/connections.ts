import { z } from "zod";

const id = z.string().min(1).max(64);

/** The records a reader can link to each other. Books are linked from the Note or essay itself. */
export const LINKABLE = ["note", "essay", "subject"] as const;
export type Linkable = (typeof LINKABLE)[number];

export const cleanName = (name: string) => name.normalize("NFC").replace(/\s+/g, " ").trim();
export const nameKey = (name: string) => cleanName(name).toLowerCase();
const name = z.string().transform(cleanName).pipe(z.string().min(1, "Add a name.").max(120));

export const subjectInput = z.strictObject({ name });
export const subjectChange = z.strictObject({ name: name.optional(), mainEssayId: id.nullable().optional() });
export const linkInput = z.strictObject({ kind: z.enum(LINKABLE), id });

export interface SubjectSummary {
  id: string;
  name: string;
  /** Linked Notes and essays that are not in Trash. */
  links: number;
}

export interface SubjectPage {
  subjects: SubjectSummary[];
  next: string | null;
  total: number;
}

export interface Subject extends SubjectSummary {
  mainEssay: { id: string; title: string } | null;
  reflections: number;
}

/** One link, seen from the record it was asked about. */
export interface LinkedItem {
  /** The link, not the record. */
  id: string;
  kind: Linkable;
  recordId: string;
  /** A title, a name or the first words. */
  title: string;
  detail: string;
  /** This link joins a subject and its main essay. */
  main: boolean;
}

export interface LinkedPage {
  links: LinkedItem[];
  next: string | null;
  total: number;
}

export const DECISIONS = [
  { value: "keep", label: "I keep the claim" },
  { value: "qualify", label: "It needs a qualification" },
  { value: "revise", label: "I would change it" },
] as const;
export type Decision = (typeof DECISIONS)[number]["value"];
const decision = z.enum(["keep", "qualify", "revise"]).nullable();

export const MAX_EVIDENCE = 20;
const words = z.string().max(500_000);
export const MAX_CLAIM = 2000;
/** Words from elsewhere as a claim. Longer ones end at a whole word and an ellipsis, so the cut shows. */
export const asClaim = (words: string): string => {
  const claim = words.trim();
  return claim.length <= MAX_CLAIM ? claim : `${claim.slice(0, MAX_CLAIM - 1).replace(/\s+\S*$/, "")}…`;
};
const claim = z.string().trim().min(1, "Write the claim.").max(MAX_CLAIM);
const text = z
  .string()
  .max(50_000)
  .refine((value) => value.trim() !== "", "Write what you think.");

export const reflectionInput = z.strictObject({
  /** Chosen by the form, so a repeated request after a lost reply saves one reflection. */
  id: z.uuid().optional(),
  claim,
  question: z.string().max(1000).default(""),
  decision: decision.default(null),
  text,
  from: linkInput.nullable().default(null),
  evidence: z
    .array(z.strictObject({ noteId: id, start: z.int().nonnegative(), end: z.int().positive(), words }))
    .max(MAX_EVIDENCE)
    .default([]),
});
/** Correct the wording. Changing your mind is a new reflection. */
export const reflectionChange = z.strictObject({ baseRevision: z.int().positive(), claim, text });

export interface Evidence {
  id: string;
  /** Null once the Note is gone. The copied words stay. */
  noteId: string | null;
  text: string;
  source: string;
  /** The Note no longer says this at that place. */
  changed: boolean;
}

export interface Reflection {
  id: string;
  revision: number;
  claim: string;
  question: string;
  decision: Decision | null;
  text: string;
  from: { kind: Linkable; id: string; title: string } | null;
  createdAt: string;
  correctedAt: string | null;
  evidence: Evidence[];
  /** Names of the artifacts found by saving it. */
  artifacts: string[];
}

export interface ReflectionPage {
  reflections: Reflection[];
  next: string | null;
  total: number;
}
