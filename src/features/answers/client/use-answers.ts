"use client";

import { useCallback, useRef } from "react";
import { type Resource, useResource } from "@/ui/use-resource";
import type { AnswerSettings } from "../shared/answers";

export interface Answers extends Resource<AnswerSettings> {
  /** Send one change after the other, so that an earlier reply never shows over a later choice. */
  save: (work: () => Promise<AnswerSettings>) => Promise<void>;
}

/** The AI settings, which two parts of Settings change. */
export function useAnswers(): Answers {
  const resource = useResource<AnswerSettings>("/answers");
  const { set } = resource;
  const last = useRef<Promise<unknown>>(Promise.resolve());
  const save = useCallback(
    (work: () => Promise<AnswerSettings>) => {
      const next = last.current.then(work).then(set);
      last.current = next.catch(() => {});
      return next;
    },
    [set],
  );
  return { ...resource, save };
}
