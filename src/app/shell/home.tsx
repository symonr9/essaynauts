"use client";

import Link from "next/link";
import { useSettings } from "@/features/settings/client/settings-context";
import { Tour } from "./tour";

export function Home() {
  const { settings } = useSettings();
  if (!settings.welcomed) return <Tour />;
  return (
    <>
      <section className="panel stack">
        <h1>Make something of what you read.</h1>
        <p className="quiet">Your library stays on this device and works without a connection.</p>
        <div className="row">
          <Link className="button" href="/welcome">
            Take the tour again
          </Link>
          <Link className="button" href="/settings">
            Open settings
          </Link>
        </div>
      </section>
    </>
  );
}
