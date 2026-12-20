"use client";

import { type ReactNode, useEffect, useState } from "react";
import { api, messageOf } from "@/ui/api";
import { Button, Message } from "@/ui/controls";
import type { Settled } from "../shared/worlds";

let queue: Promise<unknown> = Promise.resolve();

/** Ask for designs until every discovery has one. Requests from several places wait for each other. */
export function settleAll(): Promise<Settled> {
  const run = async () => {
    for (let before = Infinity; ;) {
      const state = await api<Settled>("POST", "/worlds/settle");
      // Without progress, another request would change nothing.
      if (!state.left || state.left >= before) return state;
      before = state.left;
    }
  };
  const next = queue.then(run, run);
  queue = next.catch(() => {});
  return next;
}

/** Show worlds and discoveries once they have their designs. A problem here never hides what is already there. */
export function Settling({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"busy" | "done" | { error: string }>("busy");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let isHere = true;
    const show = (next: "done" | { error: string }) => isHere && setState(next);
    const gap = "Some discoveries have no design yet. They are still yours, and your books are unchanged.";
    settleAll()
      .then(({ left, unresolved }) => show(left || unresolved ? { error: gap } : "done"))
      .catch((reason) => show({ error: messageOf(reason) }));
    return () => {
      isHere = false;
    };
  }, [attempt]);
  if (state === "busy") {
    return (
      <p className="quiet" role="status">
        Looking at what grew here…
      </p>
    );
  }
  return (
    <>
      {state !== "done" && (
        <Message tone="warn">
          <p>{state.error}</p>
          <div>
            <Button
              onClick={() => {
                setState("busy");
                setAttempt(attempt + 1);
              }}
            >
              Retry
            </Button>
          </div>
        </Message>
      )}
      {children}
    </>
  );
}
