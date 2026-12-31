"use client";

import Link from "next/link";
import { usePathname, useRouter, useSelectedLayoutSegments } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useSettings } from "@/features/settings/client/settings-context";
import { Announcer } from "@/features/worlds/client/announcer";
import { DesignLineRunner } from "@/features/worlds/client/design-line";
import { useNews } from "@/features/worlds/client/news";
import { PlaceWindows } from "@/features/worlds/client/place-picker";
import { messageOf } from "@/ui/api";
import { Button } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { ItemWindow } from "@/ui/item-window";
import { isGuarded, mayLeave } from "@/ui/leave-guard";
import { useOverNotes, useWaitingItem } from "@/ui/over-notes";
import { PageAddress, usePagePath } from "@/ui/page-address";
import { PageSlots } from "@/ui/page-top";
import { Toasts } from "@/ui/toast";
import { TooltipLayer } from "@/ui/tooltip";
import { visit } from "@/ui/trail";
import { type Destination, DESTINATIONS, SETTINGS } from "./destinations";

type Report = (error: string | null) => void;

interface RailLinkProps extends Destination {
  collapsed: boolean;
  /** How many new things wait there. */
  news?: number;
}

/** More than this says enough. */
const MOST_NEWS = 99;

function RailLink({ href, label, long = "", icon, also, collapsed, news = 0 }: RailLinkProps) {
  const pathname = usePagePath();
  const current =
    href === "/" ? pathname === "/" : [href, ...(also ?? [])].some((start) => pathname.startsWith(start));
  return (
    <Link
      className="rail-link"
      href={href}
      aria-current={current ? "page" : undefined}
      data-tip={collapsed ? label : undefined}
    >
      <Icon name={icon} />
      <span className="rail-label">
        {long && <span className="rail-long">{long}</span>}
        {label.slice(long.length)}
      </span>
      {news > 0 && (
        <span className="rail-news">
          {news > MOST_NEWS ? `${MOST_NEWS}+` : news}
          <span className="visually-hidden"> new</span>
        </span>
      )}
    </Link>
  );
}

function ThemeButton({ report }: { report: Report }) {
  const { settings, change } = useSettings();
  const night = settings.theme === "night";
  const name = `${night ? "Night" : "Day"} theme. Switch to ${night ? "Day" : "Night"}`;
  return (
    <button
      type="button"
      className="rail-link rail-theme"
      aria-label={name}
      data-tip={name}
      onClick={() => {
        report(null);
        change({ theme: night ? "day" : "night" }).catch((reason) => report(messageOf(reason)));
      }}
    >
      <Icon name={night ? "moon" : "sun"} />
      <span className="rail-label">{night ? "Night" : "Day"} theme</span>
    </button>
  );
}

/** A tap toggles at once. A failed save still toggles for this visit and says why it will not last. */
function useRailCollapsed(report: Report) {
  const { settings, change } = useSettings();
  // The latest choice shows until its own save succeeds. If that save fails, it stays for this visit.
  const [visit, setVisit] = useState<boolean | null>(null);
  const latest = useRef(0);
  const collapsed = visit ?? settings.railCollapsed;
  const toggle = () => {
    const next = !collapsed;
    const turn = ++latest.current;
    report(null);
    setVisit(next);
    change({ railCollapsed: next })
      .then(() => {
        if (turn === latest.current) setVisit(null);
      })
      .catch((reason) => report(messageOf(reason)));
  };
  return [collapsed, toggle] as const;
}

/** Save open writing before following a link inside the application. Stay if the save fails. */
function useSafeLinks() {
  const router = useRouter();
  useEffect(() => {
    const follow = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.<HTMLAnchorElement>("a[href]");
      if (!link || !isGuarded() || event.button || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (link.origin !== location.origin || link.hash || link.target || link.download) return;
      event.preventDefault();
      event.stopPropagation();
      void mayLeave().then((safe) => {
        if (safe) router.push(link.pathname + link.search);
      });
    };
    document.addEventListener("click", follow, true);
    return () => document.removeEventListener("click", follow, true);
  }, [router]);
}

/** Remember the pages opened in this tab, for their Back buttons. */
function useTrail(under: string | null) {
  const pathname = usePathname();
  useEffect(() => visit(pathname, under), [pathname, under]);
}

/** A dialog holds something unfinished. The window of an item does not, because its drafts stay in this tab. */
const isBusyDialog = () => document.querySelector("dialog:modal:not(.item-window)") !== null;

/** Ctrl+K or Command+K opens search from anywhere, and goes to its box when it is open. */
function useSearchKey() {
  const router = useRouter();
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey)) return;
      if (event.altKey || event.shiftKey || event.defaultPrevented) return;
      event.preventDefault();
      if (isBusyDialog()) return;
      const box = document.querySelector<HTMLElement>("[data-search-library]");
      if (box && !document.querySelector("dialog:modal")) box.focus();
      else
        void mayLeave().then((safe) => {
          if (safe) router.push("/search");
        });
    };
    document.addEventListener("keydown", press);
    return () => document.removeEventListener("keydown", press);
  }, [router]);
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.matches("input:not([type=checkbox], [type=radio], [type=range]), textarea, [role=textbox]"));

/** The key that types an N. With Alt held a Mac types another sign, and then the key's place decides. */
const isN = ({ key, code }: KeyboardEvent) =>
  key.toLowerCase() === "n" || (code === "KeyN" && !/^[a-z]$/i.test(key));

/** Alt+N starts a Note from anywhere but a text field, where some keyboards type a letter with it. */
function useNoteKey() {
  const router = useRouter();
  const overNotes = useOverNotes();
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (!isN(event) || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.defaultPrevented || event.repeat || isTyping(event.target)) return;
      event.preventDefault();
      if (isBusyDialog() || location.pathname + location.search === "/notes/new") return;
      void mayLeave().then((safe) => {
        if (!safe) return;
        // The page of a new Note makes room for the next one.
        if (location.pathname === "/notes/new" && !document.querySelector("dialog:modal"))
          overNotes("/notes/new");
        else router.push("/notes/new");
      });
    };
    document.addEventListener("keydown", press);
    return () => document.removeEventListener("keydown", press);
  }, [router, overNotes]);
}

interface ShellProps {
  profileLabel: string | null;
  /** One item shown over the page the reader came from. */
  item: ReactNode;
  children: ReactNode;
}

export function Shell(props: ShellProps) {
  // The router marks a page shown over another one with a dot in brackets.
  const isCovered = useSelectedLayoutSegments("window").some((part) => part.startsWith("(.)"));
  return (
    <PageAddress isCovered={isCovered}>
      <Frame {...props} isCovered={isCovered} />
    </PageAddress>
  );
}

function Frame({ profileLabel, item, isCovered, children }: ShellProps & { isCovered: boolean }) {
  const under = usePagePath();
  useSafeLinks();
  useTrail(isCovered ? under : null);
  useSearchKey();
  useNoteKey();
  useWaitingItem();
  const [error, setError] = useState<string | null>(null);
  const [collapsed, toggle] = useRailCollapsed(setError);
  const news = useNews();
  const newAt: Record<string, number> = { "/planets": news.planets, "/journal": news.finds };
  const profile = profileLabel && `${profileLabel} profile`;
  return (
    <div className="shell" data-rail={collapsed ? "collapsed" : undefined}>
      <a className="button skip" href="#content">
        Skip to content
      </a>
      <header className="rail" data-tip-side={collapsed ? "end" : undefined}>
        <Link className="brand" href="/" data-tip={collapsed ? "essaynauts" : undefined}>
          <Icon name="logo" />
          <span className="rail-label">essaynauts</span>
        </Link>
        <nav aria-label="Main">
          {DESTINATIONS.map((destination) => (
            <RailLink
              key={destination.href}
              {...destination}
              collapsed={collapsed}
              news={newAt[destination.href]}
            />
          ))}
        </nav>
        <div className="rail-foot">
          {/* A long label is cut short here, so the full text stays in the tooltip and the name. */}
          {profile && (
            <p className="profile-label" title={profile}>
              {profile}
            </p>
          )}
          <ThemeButton report={setError} />
          <div className="rail-tools">
            <nav aria-label="Application">
              <RailLink {...SETTINGS} collapsed={collapsed} />
            </nav>
            <Button
              kind="quiet"
              className="rail-toggle"
              icon={collapsed ? "rail-open" : "rail-close"}
              iconOnly={collapsed ? "Expand navigation" : "Collapse navigation"}
              aria-expanded={!collapsed}
              onClick={toggle}
            />
          </div>
        </div>
      </header>
      <div className="shell-main">
        {error && (
          <p role="alert" className="shell-alert small">
            <Icon name="warn" />
            {error}
          </p>
        )}
        <main id="content" className="content" tabIndex={-1}>
          <PageSlots>{children}</PageSlots>
        </main>
      </div>
      <ItemWindow open={isCovered} under={under}>
        {item}
      </ItemWindow>
      <Toasts isActive={!isCovered} />
      <PlaceWindows />
      <Announcer />
      <DesignLineRunner />
      <TooltipLayer />
    </div>
  );
}
