import { z } from "zod";

export const THEMES = ["night", "day"] as const;
export const MOTIONS = ["system", "reduced", "paused"] as const;

export const settingsChange = z.strictObject({
  theme: z.enum(THEMES).optional(),
  motion: z.enum(MOTIONS).optional(),
  completionMinimum: z.int().min(0).max(100_000).optional(),
  welcomed: z.literal(true).optional(),
  railCollapsed: z.boolean().optional(),
  sidebarStartsOpen: z.boolean().optional(),
});
export type SettingsChange = z.infer<typeof settingsChange>;

export interface Settings {
  theme: (typeof THEMES)[number];
  motion: (typeof MOTIONS)[number];
  /** As the reader entered it. Use effectiveMinimum for decisions. */
  completionMinimum: number;
  welcomed: boolean;
  /** Whether the navigation rail shows only its icons. */
  railCollapsed: boolean;
  /** Whether a new essay opens with the writing sidebar shown. */
  sidebarStartsOpen: boolean;
}

export const LOWEST_MINIMUM = 100;
export const effectiveMinimum = (setting: number) => Math.max(LOWEST_MINIMUM, setting);
