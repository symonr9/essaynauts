"use client";

import { type MouseEvent, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { api, messageOf } from "@/ui/api";
import { tellArrived } from "@/ui/changes";
import { Button } from "@/ui/controls";
import { rescueFocus, SLOW_LIST } from "@/ui/rescue-focus";
import type { DesignLine } from "../shared/worlds";
import { settleAll, whenForming } from "./settling";

/*
 * One line for every design a model makes. It goes on while any page is open. The server decides what comes next and
 * whether there is room for it, so a second tab changes nothing.
 */

interface State {
  line: DesignLine | null;
  /** Rises when a creature may have got its design, here or in another tab, so pages look again. */
  version: number;
}
const FIRST: State = { line: null, version: 0 };
let state = FIRST;
const listeners = new Set<() => void>();
const publish = (next: Partial<State>) => {
  state = { ...state, ...next };
  for (const heard of listeners) heard();
};
const subscribe = (heard: () => void) => {
  listeners.add(heard);
  return () => void listeners.delete(heard);
};

/** Long enough for the app to come back after a restart. */
const LOST_MS = 30_000;
let isRunning = false;
/** Someone asked while the last request was on its way. */
let isAsked = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const wakeAt = (time: number) => {
  clearTimeout(timer);
  timer = setTimeout(nudgeDesigns, Math.max(1000, time - Date.now()));
};

/** Take in what the server says. Another tab may have made a design, or one ended before this page opened. */
async function learn(line: DesignLine) {
  const before = state.line;
  const isBusy = line.hold?.why === "busy";
  const isDone =
    line.made !== null ||
    (before && (line.waiting < before.waiting || (before.hold?.why === "busy" && !isBusy)));
  // One that became a preset gets its built-in design now.
  if (isDone) await settleAll().catch(() => {});
  // A page that just opened has read everything, unless a design came at that moment.
  const isNews = isDone || (before ? line.waiting !== before.waiting : line.waiting + line.sent > 0);
  publish({ line, version: state.version + (isNews ? 1 : 0) });
  if (isDone) tellArrived();
}

async function run() {
  do {
    isAsked = false;
    const { line: before } = state;
    // A hold that has run out says nothing about the request that starts now.
    if (before?.hold?.until && Date.parse(before.hold.until) <= Date.now())
      publish({ line: { ...before, hold: null } });
    const line = await api<DesignLine>("POST", "/designs/next");
    await learn(line);
    if (line.hold?.until && line.waiting) wakeAt(Date.parse(line.hold.until));
    if (line.waiting && !line.hold) isAsked = true;
  } while (isAsked);
}

/** Make what waits, one after the other. Calling it again while it works is free. */
export function nudgeDesigns(): void {
  isAsked = true;
  if (isRunning) return;
  isRunning = true;
  clearTimeout(timer);
  run()
    .catch(() => wakeAt(Date.now() + LOST_MS))
    .finally(() => (isRunning = false));
}

export const useDesignLine = (): State =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => FIRST,
  );

/** Keeps the line going, wherever the reader is. */
export function DesignLineRunner() {
  useEffect(() => {
    whenForming(nudgeDesigns);
    const look = () => {
      if (document.visibilityState === "visible") refreshDesigns().catch(() => wakeAt(Date.now() + LOST_MS));
    };
    look();
    // The reader may have let the line go on in another tab.
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);
  return null;
}

/** Show a new state after a change the reader made, and let the line go on. */
async function change(work: () => Promise<DesignLine>) {
  const line = await work();
  // The choice is saved by now, so a design that fails here must not report it as lost.
  await settleAll().catch(() => {});
  publish({ line, version: state.version + 1 });
  tellArrived();
  nudgeDesigns();
}
export const choosePreset = (essayId: string, preset: boolean) =>
  change(() => api<DesignLine>("PUT", `/essays/${essayId}/preset`, { preset }));
/** Show the planet a work has now, or ask for a new design. */
export const chooseWorldPreset = (bookId: string, preset: boolean) =>
  change(() => api<DesignLine>("PUT", `/worlds/${bookId}/preset`, { preset }));
const chooseFloraPreset = (id: string) => change(() => api<DesignLine>("POST", `/journal/${id}/preset`));
/** Look at the line, when the app opens or the AI settings change, and go on when something waits. */
export async function refreshDesigns() {
  const line = await api<DesignLine>("GET", "/designs");
  await learn(line);
  if (line.waiting) nudgeDesigns();
}
const resumeDesigns = async () => {
  await api("PATCH", "/answers", { designs: { paused: false } });
  await refreshDesigns();
};
export const retryDesigns = () => change(() => api<DesignLine>("POST", "/designs/retry"));

/** Such as "3:40 PM". */
const shownTime = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** How each kind is named, and how to stop waiting for it. */
const KINDS = {
  fauna: { name: "Fauna", stop: (essayId: string) => choosePreset(essayId, true) },
  flora: { name: "Flora", stop: chooseFloraPreset },
  planet: { name: "planet", stop: (bookId: string) => chooseWorldPreset(bookId, true) },
};

interface FormingProps {
  kind: keyof typeof KINDS;
  /** The essay of a creature, the entry of a plant or the work of a planet. Null while the essay is in Trash. */
  from: string | null;
  /** Leave out on its own entry. */
  entry?: string;
  /** It has a design already, which stays when the reader stops waiting. */
  hasDesign?: boolean;
}

/** What stands beside a silhouette until its design is ready. Its entry works meanwhile. */
export function Forming({ kind, from, entry, hasDesign }: FormingProps) {
  const { name, stop } = KINDS[kind];
  // It was just found, or the page opened on one that waits.
  useEffect(() => {
    if (from) nudgeDesigns();
  }, [from]);
  const { line } = useDesignLine();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hold = line?.hold?.why === "busy" ? null : line?.hold;
  const act = (work: () => Promise<void>) => (event: MouseEvent<HTMLElement>) => {
    // What was pressed can leave with the silhouette, and what stands around it stays.
    const around = event.currentTarget.closest<HTMLElement>("[data-creature]");
    setBusy(true);
    setError(null);
    work()
      .then(() => rescueFocus(() => around, SLOW_LIST))
      .catch((reason: unknown) => setError(messageOf(reason)))
      .finally(() => setBusy(false));
  };
  return (
    <div className="forming stack-tight">
      <p className="quiet">
        {hold ? (
          <>
            {hold.message}{" "}
            {hold.why === "limit" && hold.until
              ? `Your ${name} will start forming around ${shownTime(hold.until)}.`
              : `Your ${name} will keep its place.`}
          </>
        ) : !from ? (
          "Its design waits until its essay leaves Trash."
        ) : (
          <span className="forming-now">
            <span className="working" aria-hidden="true" />
            {(line?.waiting ?? 0) > 1
              ? "Forming. New designs are made one at a time."
              : `Creating your ${name}…`}
          </span>
        )}
      </p>
      {entry && (
        <p>
          <Link href={`/journal/${entry}`}>Open its entry</Link>
        </p>
      )}
      <div className="row">
        {hold?.why === "failed" && (
          <Button busy={busy} onClick={act(retryDesigns)}>
            Try again
          </Button>
        )}
        {hold?.why === "paused" && (
          <Button busy={busy} onClick={act(resumeDesigns)}>
            Resume
          </Button>
        )}
        {from && (
          <Button busy={busy} onClick={act(() => stop(from))}>
            {hasDesign ? "Keep the old design" : "Use a preset"}
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="small">
          {error}
        </p>
      )}
    </div>
  );
}

/** Before a creature is unlocked, the writer can keep its essay out of what is sent. */
export function PresetChoice({ essayId, isPreset }: { essayId: string; isPreset: boolean }) {
  const [chosen, setChosen] = useState(isPreset);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <label className="choice">
        <input
          type="checkbox"
          checked={chosen}
          onChange={({ target }) => {
            const next = target.checked;
            setChosen(next);
            setError(null);
            choosePreset(essayId, next).catch((reason: unknown) => {
              setChosen(!next);
              setError(messageOf(reason));
            });
          }}
        />
        <span>
          Use a preset
          <span className="choice-hint small quiet">Picks a built-in creature and skips your AI</span>
        </span>
      </label>
      {error && (
        <p role="alert" className="small">
          {error}
        </p>
      )}
    </div>
  );
}
