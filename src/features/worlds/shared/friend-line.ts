import { z } from "zod";
import { says } from "./drawn";

const names = /\{[ab]\}/g;
/**
 * What a model writes when two finds become friends. {a} and {b} stand for their names, which it is never told, so a
 * nickname stays on this device. `docs/ai/schemas/friend-line.v1.schema.json` says the same.
 */
export const friendLine = z.strictObject({
  line: z
    .string()
    .trim()
    .max(180)
    .refine(
      (line) =>
        line.includes("{a}") &&
        line.includes("{b}") &&
        (line.match(names)?.length ?? 0) <= 4 &&
        // Without the two names, no other braces, links or markup may be left.
        says(180).safeParse(line.replace(names, "it")).success,
    ),
});
