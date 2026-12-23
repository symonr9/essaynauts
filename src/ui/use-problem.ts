"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * What went wrong with a change. A change can fail after the reader closed the part of the page that asked for it. The
 * message then goes to `onLate`, which shows it somewhere that is still open.
 */
export function useProblem(onLate?: (text: string) => void): [string | null, (text: string | null) => void] {
  const [problem, setProblem] = useState<string | null>(null);
  const shown = useRef(false);
  const late = useRef(onLate);
  useEffect(() => {
    late.current = onLate;
  });
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  const report = useCallback((text: string | null) => {
    if (shown.current) setProblem(text);
    else if (text) late.current?.(text);
  }, []);
  return [problem, report];
}
