"use client";

import { useCallback, useRef, useState } from "react";

/** Show a choice as soon as it is made. Once its latest save ends, show what is saved, which undoes one that failed. */
export function usePending<Value>(saved: Value): [Value, (value: Value, save: Promise<unknown>) => void] {
  const [pending, setPending] = useState<{ value: Value } | null>(null);
  const latest = useRef(0);
  const hold = useCallback((value: Value, save: Promise<unknown>) => {
    const mine = ++latest.current;
    setPending({ value });
    save.catch(() => {}).finally(() => mine === latest.current && setPending(null));
  }, []);
  return [pending ? pending.value : saved, hold];
}
