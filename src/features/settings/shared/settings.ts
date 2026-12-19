import { z } from "zod";

export const THEMES = ["night", "day"] as const;
export const MOTIONS = ["system", "reduced", "paused"] as const;

export const settingsChange = z.strictObject({
  theme: z.enum(THEMES).optional(),
  motion: z.enum(MOTIONS).optional(),
  welcomed: z.literal(true).optional(),
});
export type SettingsChange = z.infer<typeof settingsChange>;

export interface Settings {
  theme: (typeof THEMES)[number];
  motion: (typeof MOTIONS)[number];
  welcomed: boolean;
}
