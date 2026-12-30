"use client";

import { useEffect, useState } from "react";
import { api } from "@/ui/api";
import { onArrived, onWritten } from "@/ui/changes";
import type { News } from "../shared/planets";

/** Several saves in a row are counted once. */
const SOON_MS = 400;

/** How many new planets and finds wait to be seen, for the navigation. It is never worth a message when it fails. */
export function useNews(): News {
  const [news, setNews] = useState<News>({ planets: 0, finds: 0 });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let request: AbortController | undefined;
    const read = () => {
      request?.abort();
      const { signal } = (request = new AbortController());
      api<News>("GET", "/news", undefined, signal)
        .then((next) =>
          setNews((now) => (now.planets === next.planets && now.finds === next.finds ? now : next)),
        )
        .catch(() => {});
    };
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(read, SOON_MS);
    };
    soon();
    const stops = [onWritten(soon), onArrived(soon)];
    return () => {
      clearTimeout(timer);
      request?.abort();
      stops.forEach((stop) => stop());
    };
  }, []);
  return news;
}
