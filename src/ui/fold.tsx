"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";
import { useWindow } from "./in-window";
import { inFront } from "./rescue-focus";

const keyOf = (id: string) => `essaynauts-folded:${id}`;
/** Which sections are folded is remembered in this browser. It says nothing about what is in them. */
const remembered = {
  isFolded(id: string) {
    try {
      return localStorage.getItem(keyOf(id)) !== null;
    } catch {
      return false;
    }
  },
  write(id: string, folded: boolean) {
    try {
      if (folded) localStorage.setItem(keyOf(id), "yes");
      else localStorage.removeItem(keyOf(id));
    } catch {
      // The browser refuses storage. The section still folds for this visit.
    }
  },
};

/** Open a section the reader just asked to see, whether it is on the page already or about to be. */
export function unfold(id: string) {
  remembered.write(id, false);
  const section = inFront().querySelector(`[data-fold="${id}"]`)?.closest("details");
  if (section) section.open = true;
}

interface FoldProps {
  /** Names the heading, so a link can lead here, and remembers whether the section is folded. */
  id: string;
  title: string;
  /** Draw the section as a panel of its own. */
  panel?: boolean;
  children: ReactNode;
}

/** A section with a heading that opens and closes it. It starts open and stays as the reader left it. */
export function Fold({ id, title, panel, children }: FoldProps) {
  const section = useRef<HTMLDetailsElement>(null);
  // The page under a window may have a section with this name.
  const name = useWindow() ? `window-${id}` : id;
  // Before the browser reports the section as open, because that report would erase what is remembered.
  useLayoutEffect(() => {
    const element = section.current!;
    const isWanted = () => location.hash === `#${id}`;
    if (remembered.isFolded(id) && !isWanted()) element.open = false;
    // A link to a folded section opens it.
    const arrive = () => {
      if (isWanted()) element.open = true;
    };
    window.addEventListener("hashchange", arrive);
    return () => window.removeEventListener("hashchange", arrive);
  }, [id]);
  return (
    <section className={panel ? "panel" : undefined} aria-labelledby={name}>
      <details
        ref={section}
        className="fold"
        open
        onToggle={(event) => {
          if (event.target === event.currentTarget) remembered.write(id, !event.currentTarget.open);
        }}
      >
        <summary>
          <h2 id={name} data-fold={id}>
            {title}
          </h2>
        </summary>
        <div className="stack fold-body">{children}</div>
      </details>
    </section>
  );
}
