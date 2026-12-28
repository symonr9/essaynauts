"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MouseEvent } from "react";
import { Icon } from "./icon";
import { useWindow } from "./in-window";
import { usePagePath } from "./page-address";
import { placeName, usePrevious } from "./trail";

/** True when the browser's own Back leads to this address, which also brings back the reader's place on that page. */
function isBehind(path: string): boolean {
  const { navigation } = window as unknown as {
    navigation?: { currentEntry: { index: number } | null; entries(): { url: string | null }[] };
  };
  const at = navigation?.currentEntry?.index;
  const url = at === undefined ? null : navigation!.entries()[at - 1]?.url;
  return Boolean(url && new URL(url).pathname === path);
}

interface BackLinkProps {
  /** Where to go when the reader opened this page directly. */
  home: string;
  iconOnly?: boolean;
}

/** Back to the page the reader came from, by name. */
export function BackLink({ home, iconOnly }: BackLinkProps) {
  const router = useRouter();
  const around = useWindow();
  const here = usePagePath();
  const previous = usePrevious(here);
  const name = (previous && placeName(previous)) || null;
  const path = name ? previous! : home;
  const label = name ?? placeName(home.replace(/\?.*/, "")) ?? "the list";
  const tip = `Back to ${label}`;
  // A window has its own way out. This leads back to an item that was open in it before.
  if (around && (!around.hasBefore || [previous, here].includes(around.under))) return null;
  const go = (event: MouseEvent) => {
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (!name || !isBehind(path)) return;
    event.preventDefault();
    router.back();
  };
  return (
    <Link
      className="button back-link"
      data-kind="quiet"
      data-icon-only={iconOnly ? "" : undefined}
      data-tip={iconOnly ? tip : undefined}
      href={path}
      aria-label={tip}
      onClick={go}
    >
      <Icon name="back" />
      {!iconOnly && <span>{`${label[0]!.toUpperCase()}${label.slice(1)}`}</span>}
    </Link>
  );
}
