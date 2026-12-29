import { colorsOf } from "./ink";
import type { Draw } from "./kits";
import type { Idea } from "./words";

/** One body that a creature can have. */
export interface Creature {
  name: string;
  idea: Idea;
  /** The body color and the accent color, each with a shade and a light. */
  colors: readonly string[];
  /** Words that point an essay to this one before the others with its idea. */
  hints: readonly string[];
  draw: Draw;
}

/** `colors` is two hex colors to shade, or all six. */
export function made(name: string, idea: Idea, colors: string, hints: string, draw: Draw): Creature {
  const given = colors.split(" ");
  return {
    name,
    idea,
    colors: given.length === 6 ? given.map((hex) => `#${hex}`) : colorsOf(colors),
    hints: hints.split(" "),
    draw,
  };
}
