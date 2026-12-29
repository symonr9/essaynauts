"use client";

import { type HTMLAttributes, useEffect, useState } from "react";
import type { Answer } from "../shared/answers";

/** The point or the passage that the reader is looking at. Points count from 0 and passages from 1. */
type Lit = { point: number } | { source: number } | null;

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
  const [state, setLit] = useState<{ of: Answer | null; lit: Lit }>({ of: null, lit: null });
  // What was lit in an earlier summary means nothing in the next one.
  const lit = state.of === answer ? state.lit : null;
  const isLit = lit !== null;
  useEffect(() => {
    if (!isLit) return;
    // A finger never leaves, so the next touch elsewhere ends it.
    const clear = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") setLit({ of: null, lit: null });
    };
    document.addEventListener("pointerdown", clear);
    return () => document.removeEventListener("pointerdown", clear);
  }, [isLit]);
  const cites = (point: number, source: number) => !!answer?.points[point]?.sources.includes(source - 1);
  const handlers = (mine: NonNullable<Lit>): HTMLAttributes<HTMLElement> => {
    const show = () => setLit({ of: answer, lit: mine });
    const hide = () => setLit({ of: null, lit: null });
    return {
      onPointerEnter: (event) => event.pointerType === "mouse" && show(),
      onPointerLeave: (event) => event.pointerType === "mouse" && hide(),
      onFocus: show,
      onBlur: hide,
      onClick: show,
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
