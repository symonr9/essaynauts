"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { useSettings } from "@/features/settings/client/settings-context";
import { Tour } from "./tour";

export function Home() {
  const { settings } = useSettings();
  const heading = useRef<HTMLHeadingElement>(null);
  const toured = useRef(!settings.welcomed);
  useEffect(() => {
    // The button that finished the tour is gone, so continue from the new page's heading.
    if (toured.current && settings.welcomed) heading.current?.focus();
  }, [settings.welcomed]);
  if (!settings.welcomed) return <Tour />;
  return (
    <>
      <section className="panel stack">
        <h1 ref={heading} tabIndex={-1}>
          Make something of what you read.
        </h1>
        <p className="quiet">Your library stays on this device and works without a connection.</p>
        <div className="row">
          <Link className="button" data-kind="primary" href="/essays/new">
            Start a blank essay
          </Link>
          <Link className="button" href="/prompts">
            Find a prompt
          </Link>
          <Link className="button" href="/library">
            Open my library
          </Link>
          <Link className="button" href="/essays">
            Open my essays
          </Link>
          <Link className="button" href="/worlds">
            Visit my worlds
          </Link>
          <Link className="button" href="/example">
            Try the guided example
          </Link>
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
