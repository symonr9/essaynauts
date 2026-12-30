"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useRef, useSyncExternalStore } from "react";
import { Button } from "./controls";
import { Icon, type IconName } from "./icon";
import { rescueFocus } from "./rescue-focus";

/** A short message about something that just happened. Whatever it offers can be done elsewhere too. */
export interface Toast {
  picture?: ReactNode;
  title: string;
  text?: string;
  /** How far something has come, beside its words. */
  progress?: { value: number; max: number };
  action?: { label: string; icon?: IconName } & ({ href: string } | { onSelect: () => void });
  /** Stay until the reader closes it. Others leave after a while. */
  isLasting?: boolean;
  /** Only nice to know, so it never takes the place of a message that offers something. */
  isMinor?: boolean;
  /** What went wrong is said at once. */
  isProblem?: boolean;
}
interface Shown extends Toast {
  id: number;
}

/** Long enough to read twice. It waits while the reader is on it or behind a dialog. */
const STAYS_MS = 9000;
/** Longer when it offers something, so there is time to reach it with a keyboard. */
const OFFERS_MS = 30_000;
/** A message that waits is not worth a pile of them. */
const MOST_LASTING = 3;

let lasting: Shown[] = [];
let short: Shown | null = null;
let count = 0;
const listeners = new Set<() => void>();
const publish = () => {
  for (const heard of listeners) heard();
};
const subscribe = (heard: () => void) => {
  listeners.add(heard);
  return () => void listeners.delete(heard);
};
/** Only one shows at a time. The short one stands over one that waits, which then comes back. */
const current = () => short ?? lasting.at(-1) ?? null;
const none = () => null;

export function showToast(toast: Toast): void {
  if (toast.isMinor && current()?.action) return;
  const next = { ...toast, id: ++count };
  if (toast.isLasting) lasting = [...lasting, next].slice(-MOST_LASTING);
  else short = next;
  publish();
}
export function closeToast(id: number): void {
  if (short?.id === id) short = null;
  lasting = lasting.filter((one) => one.id !== id);
  publish();
}

/** A dialog that stands over the messages. The window of an item shows them itself. */
const isBehind = () => document.querySelector("dialog:modal:not(.item-window)") !== null;
/** The same once such a dialog has closed, because a screen reader says nothing from behind it. */
export async function showToastSoon(toast: Toast): Promise<void> {
  for (let frame = 0; frame < 60 && isBehind(); frame++) await new Promise(requestAnimationFrame);
  showToast(toast);
}

/** Where messages show. The page and the window over it each have one, and the one in front is used. */
export function Toasts({ isActive = true }: { isActive?: boolean }) {
  const toast = useSyncExternalStore(subscribe, current, none);
  const shown = isActive ? toast : null;
  return (
    <section className="toasts" aria-label="Messages">
      <div className="visually-hidden" role="status">
        {shown && !shown.isProblem && [shown.title, shown.text].filter(Boolean).join(". ")}
      </div>
      <div className="visually-hidden" role="alert">
        {shown?.isProblem && [shown.title, shown.text].filter(Boolean).join(". ")}
      </div>
      {shown && <Card key={shown.id} toast={shown} />}
    </section>
  );
}

function Card({ toast }: { toast: Shown }) {
  const { id, picture, title, text, progress, action, isLasting } = toast;
  const card = useRef<HTMLDivElement>(null);
  const close = () => {
    const isHeld = card.current?.contains(document.activeElement);
    closeToast(id);
    if (isHeld)
      rescueFocus(() => document.querySelector<HTMLElement>(".toast button, .window-body, #content"));
  };
  const hasOffer = action !== undefined;
  useEffect(() => {
    if (isLasting) return;
    let left = hasOffer ? OFFERS_MS : STAYS_MS;
    const step = 250;
    const timer = setInterval(() => {
      const isHeld = card.current?.matches(":hover, :focus-within");
      if (isHeld || document.hidden || isBehind()) return;
      left -= step;
      if (left <= 0) closeToast(id);
    }, step);
    return () => clearInterval(timer);
  }, [id, isLasting, hasOffer]);
  const face = action && (
    <>
      {action.icon && <Icon name={action.icon} />}
      {action.label}
    </>
  );
  return (
    <div
      ref={card}
      className="toast"
      role="group"
      aria-label={title}
      data-problem={toast.isProblem || undefined}
    >
      {picture && <span className="toast-picture">{picture}</span>}
      <div className="toast-words">
        <p className="toast-title">{title}</p>
        {text && <p className="small quiet">{text}</p>}
        {progress && <progress className="thin-progress" {...progress} aria-label="Progress" />}
      </div>
      {action &&
        ("href" in action ? (
          <Link className="button" href={action.href} onClick={() => closeToast(id)}>
            {face}
          </Link>
        ) : (
          <Button
            icon={action.icon}
            onClick={() => {
              close();
              action.onSelect();
            }}
          >
            {action.label}
          </Button>
        ))}
      <Button kind="quiet" icon="close" iconOnly="Close message" onClick={close} />
    </div>
  );
}
