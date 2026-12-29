"use client";

import { type HTMLAttributes, useEffect, useState } from "react";
import type { Answer } from "../shared/answers";

/** The point or the passage that the reader is looking at. Points count from 0 and passages from 1. */
type Lit = { point: number } | { source: number } | null;
/** The pointer and the keyboard each have their own, so passing over a point does not end what has focus. */
const NOTHING = { of: null, pointed: null, focused: null };

export interface Linked {
  /** Whether a point, or a numbered passage, belongs with what the reader is looking at. */
  isPointLit: (at: number) => boolean;
  isSourceLit: (number: number) => boolean;
  /** Put these on the element that stands for it. */
  forPoint: (at: number) => HTMLAttributes<HTMLElement>;
  forSource: (number: number) => HTMLAttributes<HTMLElement>;
}

/** Shows which passages a point rests on, and which points rest on a passage, by pointer, focus or tap. */
export function useLinked(answer: Answer | null): Linked {
  const [state, setState] = useState<{ of: Answer | null; pointed: Lit; focused: Lit }>(NOTHING);
  // What was lit in an earlier summary means nothing in the next one.
  const { pointed, focused } = state.of === answer ? state : NOTHING;
  const lit = pointed ?? focused;
  const isLit = lit !== null;
  useEffect(() => {
    if (!isLit) return;
    // A finger never leaves, so the next tap elsewhere ends it. A finger that scrolls cancels its pointer instead,
    // which keeps it while the reader looks for the passages.
    const clear = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") setState(NOTHING);
    };
    // Before the point or passage under the finger lights up.
    document.addEventListener("pointerup", clear, true);
    return () => document.removeEventListener("pointerup", clear, true);
  }, [isLit]);
  const cites = (point: number, source: number) => !!answer?.points[point]?.sources.includes(source - 1);
  const handlers = (mine: NonNullable<Lit>): HTMLAttributes<HTMLElement> => {
    const set = (change: { pointed: Lit } | { focused: Lit }) =>
      setState((now) => ({ ...(now.of === answer ? now : NOTHING), of: answer, ...change }));
    return {
      onPointerEnter: (event) => event.pointerType === "mouse" && set({ pointed: mine }),
      onPointerLeave: (event) => event.pointerType === "mouse" && set({ pointed: null }),
      onPointerUp: (event) => event.pointerType !== "mouse" && set({ pointed: mine }),
      onFocus: () => set({ focused: mine }),
      onBlur: () => set({ focused: null }),
    };
  };
  return {
    isPointLit: (at) => lit !== null && ("point" in lit ? lit.point === at : cites(at, lit.source)),
    isSourceLit: (number) =>
      lit !== null && ("source" in lit ? lit.source === number : cites(lit.point, number)),
    forPoint: (point) => handlers({ point }),
    forSource: (source) => handlers({ source }),
  };
}
