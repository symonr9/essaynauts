"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useState } from "react";
import { useSettings } from "@/features/settings/client/settings-context";
import { messageOf } from "@/ui/api";
import { Button } from "@/ui/controls";
import { Icon, type IconName } from "@/ui/icon";

interface Destination {
  href: string;
  label: string;
  icon: IconName;
}

/** List a destination only once it works. */
const DESTINATIONS: Destination[] = [{ href: "/", label: "Home", icon: "home" }];
const SETTINGS: Destination = { href: "/settings", label: "Settings", icon: "settings" };

function RailLink({ href, label, icon }: Destination) {
  const pathname = usePathname();
  const current = href === "/" ? pathname === "/" : pathname.startsWith(href);
  return (
    <Link className="rail-link" href={href} aria-current={current ? "page" : undefined}>
      <Icon name={icon} />
      {label}
    </Link>
  );
}

function ThemeButton() {
  const { settings, change } = useSettings();
  const [error, setError] = useState<string | null>(null);
  const night = settings.theme === "night";
  return (
    <>
      {error && (
        <span role="alert" className="small">
          {error}
        </span>
      )}
      <Button
        icon={night ? "moon" : "sun"}
        onClick={() => {
          setError(null);
          change({ theme: night ? "day" : "night" }).catch((reason) => setError(messageOf(reason)));
        }}
      >
        {night ? "Night" : "Day"}
        <span className="visually-hidden"> theme. Switch to {night ? "Day" : "Night"}</span>
      </Button>
    </>
  );
}

export function Shell({ profileLabel, children }: { profileLabel: string | null; children: ReactNode }) {
  return (
    <div className="shell">
      <a className="button visually-hidden" href="#content">
        Skip to content
      </a>
      <header className="rail">
        <Link className="brand" href="/">
          <Icon name="logo" />
          essaynauts
        </Link>
        <nav aria-label="Main">
          {DESTINATIONS.map((destination) => (
            <RailLink key={destination.href} {...destination} />
          ))}
        </nav>
        <nav aria-label="Application">
          <RailLink {...SETTINGS} />
        </nav>
      </header>
      <div>
        <div className="topbar">
          <div className="row">
            {profileLabel && <span className="profile-label">{profileLabel} profile</span>}
          </div>
          <div className="row">
            <ThemeButton />
          </div>
        </div>
        <main id="content" className="content" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
