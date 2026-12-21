import type { IconName } from "@/ui/icon";

export interface Destination {
  href: string;
  label: string;
  icon: IconName;
}

/** List a destination only once it works. Page titles take their icons from here too. */
export const DESTINATIONS = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/library", label: "Library", icon: "library" },
  { href: "/notes", label: "Notes", icon: "quote" },
  { href: "/essays", label: "Essays", icon: "essay" },
  { href: "/subjects", label: "Subjects", icon: "subject" },
  { href: "/prompts", label: "Prompts", icon: "prompt" },
  { href: "/worlds", label: "Worlds", icon: "worlds" },
  { href: "/journal", label: "Field Journal", icon: "journal" },
] as const satisfies readonly Destination[];

export const SETTINGS: Destination = { href: "/settings", label: "Settings", icon: "settings" };

/** The icon a page's title shares with its place in the navigation rail. */
export const iconFor = (href: (typeof DESTINATIONS)[number]["href"] | "/settings"): IconName =>
  href === "/settings" ? SETTINGS.icon : DESTINATIONS.find((place) => place.href === href)!.icon;
