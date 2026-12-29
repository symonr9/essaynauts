import { z } from "zod";
import { hasPage, type Medium, wordsFor } from "./media";

/** Where a reader can look for a picture. Their browser opens it, and Essaynauts never reads the page. */
export const ENGINES = [
  { value: "google", label: "Google", address: "https://www.google.com/search?udm=2&q=%s" },
  { value: "bing", label: "Bing", address: "https://www.bing.com/images/search?q=%s" },
  { value: "duckduckgo", label: "DuckDuckGo", address: "https://duckduckgo.com/?iax=images&ia=images&q=%s" },
  { value: "brave", label: "Brave", address: "https://search.brave.com/images?q=%s" },
] as const;
const engineOf = (setting: string) => ENGINES.find((engine) => engine.value === setting);
export const isOwnAddress = (setting: string) => !engineOf(setting);

function isAddress(value: string): boolean {
  // Without the marker nothing would be searched for. It may not name the site itself.
  if (value.split("%s").length !== 2) return false;
  try {
    const url = new URL(value.replace("%s", "x"));
    const other = new URL(value.replace("%s", "y"));
    return url.protocol === "https:" && !url.username && !url.password && url.host === other.host;
  } catch {
    return false;
  }
}

/** The name of a search engine, or the reader's own address with %s where the words go. */
export const imageSearch = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) => Boolean(engineOf(value)) || isAddress(value),
    "Enter an address that starts with https:// and has %s where the search words go.",
  );

export const engineName = (setting: string) => engineOf(setting)?.label ?? "the web";

export interface CoverSubject {
  title: string;
  creator: string;
  year: string;
  medium: Medium;
}

/** A book, an article or a talk is found by whose it is. Anything else is found by its year. */
export function coverSearchUrl(setting: string, { title, creator, year, medium }: CoverSubject): string {
  const address = engineOf(setting)?.address ?? (isAddress(setting) ? setting : ENGINES[0].address);
  const words = [title, medium === "book" || hasPage(medium) ? creator : year, wordsFor(medium).coverSearch]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ")
    .slice(0, 300);
  // A function, because "$&" in a title would mean something in a plain replacement.
  return address.replace("%s", () => encodeURIComponent(words.toWellFormed()));
}
