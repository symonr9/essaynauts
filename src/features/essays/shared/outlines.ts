import { z } from "zod";
import { type DocNode, type EssayDocument, plainText } from "./document";

export const MAX_OUTLINES = 100;
export const MAX_SECTIONS = 40;
const MAX_HEADING = 200;

export interface Section {
  level: number;
  text: string;
  /** Advice shown beside the essay. It is never part of the essay's text, word count or files. */
  hint?: string;
}

export interface Outline {
  id: string;
  name: string;
  sections: Section[];
}

/** Outlines that come with Essaynauts. */
export const STARTERS: Outline[] = [
  {
    id: "starter:close-reading",
    name: "Close reading",
    sections: [
      {
        level: 2,
        text: "The passage",
        hint: "Choose a few lines and cite them. Say where they come in the work and who is speaking.",
      },
      {
        level: 2,
        text: "What the words do",
        hint: "Look at word choice, images, rhythm and what is left out. Stay with what is on the page.",
      },
      {
        level: 2,
        text: "What they suggest",
        hint: "Say what those details add up to. Name the words that led you there.",
      },
      { level: 2, text: "Another way to read it", hint: "What would a reader who disagrees notice first?" },
      {
        level: 2,
        text: "Why it matters to the work",
        hint: "How does the rest of the work look after this?",
      },
    ],
  },
  {
    id: "starter:comparison",
    name: "Comparison",
    sections: [
      {
        level: 2,
        text: "The question they share",
        hint: "Find one question both works answer, such as what a person owes a friend.",
      },
      { level: 2, text: "How the first one answers", hint: "Give evidence before you judge it." },
      {
        level: 2,
        text: "How the second one answers",
        hint: "Use the same kind of evidence, so the two can be weighed.",
      },
      {
        level: 2,
        text: "Where the comparison breaks",
        hint: "Look for a scene that does not fit. What does it change?",
      },
      { level: 2, text: "What comparing them shows", hint: "Say what neither work shows alone." },
    ],
  },
  {
    id: "starter:reflection",
    name: "Personal reflection",
    sections: [
      { level: 2, text: "What happened", hint: "Begin with one moment, a place or something someone said." },
      { level: 2, text: "What I thought then", hint: "Write it as you saw it at the time." },
      { level: 2, text: "What I think now", hint: "What do you see that you missed?" },
      { level: 2, text: "What changed", hint: "A work, a person or time. Say how it moved you." },
      { level: 2, text: "What I still wonder", hint: "Leave a question open if it is open." },
    ],
  },
];

const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

const section = z.strictObject({
  level: z.int().min(1).max(6),
  text: z
    .string()
    .max(MAX_HEADING)
    .transform(oneLine)
    .pipe(z.string().min(1, "Every heading needs some text.")),
});

/** Headings as the library keeps them. */
export const storedSections = z
  .array(z.object({ level: z.number(), text: z.string(), hint: z.string().optional() }))
  .min(1);

export const outlineInput = z.strictObject({
  /** Chosen by the page, so a repeated request finds the record the first one made. */
  id: z.uuid().optional(),
  name: z.string().max(100).transform(oneLine).pipe(z.string().min(1, "Give the outline a name.")),
  sections: z.array(section).min(1, "Choose at least one heading.").max(MAX_SECTIONS),
});

/** An essay that begins with these headings and an empty paragraph under each. */
export function documentFrom(sections: Section[]): EssayDocument {
  const content = sections.flatMap(({ level, text }): DocNode[] => [
    { type: "heading", attrs: { level }, content: [{ type: "text", text }] },
    { type: "paragraph" },
  ]);
  return { v: 1, mode: "visual", content: { type: "doc", content } };
}

/**
 * The headings of an essay as plain words. Links, citations and images in a heading are dropped, and so is any
 * heading inside a quotation or a list, because those can hold someone else's text.
 */
export function headingsOf(doc: DocNode): Section[] {
  return (doc.content ?? [])
    .filter((node) => node.type === "heading")
    .map((node) => ({
      level: Math.min(6, Math.max(1, Number(node.attrs?.level) || 2)),
      text: oneLine(plainText(node)).slice(0, MAX_HEADING).trim(),
    }))
    .filter(({ text }) => text);
}
