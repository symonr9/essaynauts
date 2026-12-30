import type { IconName } from "@/ui/icon";

export interface Destination {
  href: string;
  label: string;
  icon: IconName;
  /** The part of the label that a narrow window leaves out of sight. */
  long?: string;
  /** Other addresses that belong to this place. */
  also?: readonly string[];
}

/** List a destination only once it works. Page titles take their icons from here too. */
export const DESTINATIONS = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/search", label: "Search", icon: "search" },
  { href: "/library", label: "Library", icon: "library" },
  { href: "/notes", label: "Notes", icon: "quote", also: ["/import"] },
  { href: "/essays", label: "Essays", icon: "essay" },
  { href: "/planets", label: "Planets", icon: "worlds" },
  { href: "/journal", label: "Field Journal", icon: "journal", long: "Field " },
] as const satisfies readonly Destination[];

export const SETTINGS: Destination = { href: "/settings", label: "Settings", icon: "settings" };

/** The icon a page's title shares with its place in the navigation rail. */
export const iconFor = (href: (typeof DESTINATIONS)[number]["href"] | "/settings"): IconName =>
  href === "/settings" ? SETTINGS.icon : DESTINATIONS.find((place) => place.href === href)!.icon;
