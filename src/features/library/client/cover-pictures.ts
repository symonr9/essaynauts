"use client";

/**
 * Pictures already in this tab, least recently used first. Each is an object URL, and `users` counts the covers on
 * screen that show it. Only a picture nobody shows is released, so a cover never loses its picture while visible.
 */
const KEPT = 120;
const pictures = new Map<string, { url: Promise<string>; users: number }>();

function drop(key: string) {
  const kept = pictures.get(key);
  if (!kept) return;
  pictures.delete(key);
  void kept.url.then(URL.revokeObjectURL, () => {});
}

export function release(key: string) {
  const kept = pictures.get(key);
  if (kept) kept.users = Math.max(0, kept.users - 1);
  if (pictures.size <= KEPT) return;
  for (const [name, entry] of pictures) {
    if (pictures.size <= KEPT) break;
    if (entry.users === 0) drop(name);
  }
}

/** Use a picture until `release` is called with the same key. */
export function picture(key: string, load: () => Promise<Blob>): Promise<string> {
  const known = pictures.get(key);
  if (known) {
    pictures.delete(key);
    pictures.set(key, { ...known, users: known.users + 1 });
    return known.url;
  }
  const url = load().then((blob) => URL.createObjectURL(blob));
  // A failure is not kept, so the picture can load on a later visit.
  url.catch(() => {
    if (pictures.get(key)?.url === url) pictures.delete(key);
  });
  pictures.set(key, { url, users: 1 });
  return url;
}

/** One observer for every cover on the page. A cover loads when it comes near the visible part of the page. */
const waiting = new Map<Element, () => void>();
let observer: IntersectionObserver | null = null;

export function whenNear(element: Element, show: () => void): () => void {
  if (typeof IntersectionObserver === "undefined") {
    show();
    return () => {};
  }
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        waiting.get(entry.target)?.();
        waiting.delete(entry.target);
        observer?.unobserve(entry.target);
      }
    },
    { rootMargin: "200px 0px" },
  );
  waiting.set(element, show);
  observer.observe(element);
  return () => {
    waiting.delete(element);
    observer?.unobserve(element);
  };
}
