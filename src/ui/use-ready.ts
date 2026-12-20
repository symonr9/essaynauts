"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

/** False until the page can keep what a reader types. Text typed into a form sent earlier would be lost. */
export const useReady = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
