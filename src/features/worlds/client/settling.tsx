"use client";

import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { api, messageOf } from "@/ui/api";
import { tellWritten } from "@/ui/changes";
import { Button, Message } from "@/ui/controls";
import { afterPress } from "@/ui/press";
import { rescueFocus } from "@/ui/rescue-focus";
import type { Settled } from "../shared/worlds";

let queue: Promise<unknown> = Promise.resolve();

/** The line of designs listens here, so a new planet or plant never waits for a page to ask. */
let heard: () => void = () => {};
export const whenForming = (next: () => void): void => void (heard = next);

/** Ask for designs until every discovery has one. Requests from several places wait for each other. */
export function settleAll(onStep?: (state: Settled) => void): Promise<Settled> {
  const run = async () => {
    let isForming = false;
    for (let before = Infinity; ;) {
      const state = await api<Settled>("POST", "/worlds/settle");
      onStep?.(state);
      isForming ||= state.isForming === true;
      // Without progress, another request would change nothing.
      if (!state.left || state.left >= before) {
        if (isForming) heard();
        // A design can be a new find.
        tellWritten();
        return state;
      }
      before = state.left;
    }
  };
  const next = queue.then(run, run);
  queue = next.catch(() => {});
  return next;
}

/** Making art can take a while. The list may show another page or order by then, or be gone. */
export function useLatest(reload: () => Promise<void>) {
  const latest = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => {
    latest.current = reload;
    return () => {
      latest.current = null;
    };
  }, [reload]);
  return latest;
}

/**
 * Ask once for the art a page is missing, then read the page again. Names show meanwhile. `missing` names what has no
 * art, so what never gets any is asked for once and not again.
 */
export function useArrivingArt(missing: string, reload: () => Promise<void>): void {
  const asked = useRef("");
  const latest = useLatest(reload);
  useEffect(() => {
    if (!missing || asked.current === missing) return;
    asked.current = missing;
    settleAll()
      .then(() => latest.current?.())
      .catch(() => {});
  }, [missing, latest]);
}

/** Long enough for one ordinary batch. After this the page shows what it already has. */
const PATIENCE_MS = 1500;
const GAP = "Some finds aren’t ready yet. They’re still yours, so try again in a moment.";

/**
 * Show worlds and discoveries while new ones get their designs. A few finish before anything appears. With many, the
 * page opens first and offers to show the rest, so nothing moves under someone who is reading.
 */
export function Settling({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** New designs arrived after the page opened, so it does not show them yet. */
  const [isWaiting, setWaiting] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [shown, setShown] = useState(0);
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let isHere = true;
    let isOpen = attempt > 0;
    let isLate = false;
    const reveal = () => {
      isOpen = true;
      setOpen(true);
    };
    const patience = setTimeout(reveal, PATIENCE_MS);
    settleAll((state) => {
      if (!isHere) return;
      isLate ||= isOpen;
      if (state.left) reveal();
    })
      .then(({ left, unresolved }) => isHere && setError(left || unresolved ? GAP : null))
      .catch((reason) => isHere && setError(messageOf(reason)))
      // What arrives in the middle of a press waits, so nothing moves away from under it.
      .finally(afterPress)
      .finally(() => {
        clearTimeout(patience);
        if (!isHere) return;
        setWaiting(isLate);
        setBusy(false);
        setOpen(true);
      });
    return () => {
      isHere = false;
      clearTimeout(patience);
    };
  }, [attempt]);
  if (!open) {
    return (
      <p className="quiet" role="status">
        Looking at what’s here…
      </p>
    );
  }
  return (
    <>
      {error ? (
        <Message tone="warn">
          <p>{error}</p>
          <div>
            <Button
              busy={busy}
              onClick={() => {
                setBusy(true);
                setAttempt(attempt + 1);
              }}
            >
              Try again
            </Button>
          </div>
        </Message>
      ) : (
        busy && (
          <p className="quiet" role="status">
            More finds are on their way. Feel free to look around.
          </p>
        )
      )}
      {isWaiting && !busy && !error && (
        <Message>
          <p>Your new finds are ready.</p>
          <div>
            <Button
              onClick={() => {
                setWaiting(false);
                setShown(shown + 1);
                rescueFocus(() => content.current);
              }}
            >
              Show them
            </Button>
          </div>
        </Message>
      )}
      <div ref={content} tabIndex={-1} className="stack focus-target">
        <Fragment key={shown}>{children}</Fragment>
      </div>
    </>
  );
}
