"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/**
 * One tooltip for the whole page. Any control with `data-tip` shows it on hover and keyboard focus.
 * `data-tip-side="end"` on a column of controls, such as the collapsed rail, puts it beside them instead of over the next one.
 * Where the browser has popovers it sits in the top layer, so it also shows over a modal dialog.
 * The text repeats the control's accessible name, so it stays hidden from assistive technology.
 * Escape hides it, the pointer can rest on it, and it stays until interest moves away (WCAG 1.4.13).
 */
const SHOW_MS = 150;
const HIDE_MS = 120;
const GAP = 6;

interface Shown {
  text: string;
  left: number;
  top: number;
  side: "below" | "above" | "end";
}

const subscribeNever = () => () => {};
const serverHasNone = () => false;
const supportsPopover = () =>
  typeof HTMLElement !== "undefined" && Object.hasOwn(HTMLElement.prototype, "popover");

const tipOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLElement>("[data-tip]") : null;

export function TooltipLayer() {
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  // The server page has no popover, so hydration starts without one and the browser's answer follows.
  const native = useSyncExternalStore(subscribeNever, supportsPopover, serverHasNone);

  useEffect(() => {
    let showing: ReturnType<typeof setTimeout> | undefined;
    let hiding: ReturnType<typeof setTimeout> | undefined;
    let current: HTMLElement | null = null;
    const hide = () => {
      clearTimeout(showing);
      current = null;
      setShown(null);
    };
    const show = (trigger: HTMLElement, delay: number) => {
      clearTimeout(hiding);
      clearTimeout(showing);
      if (trigger === current) return;
      showing = setTimeout(() => {
        const text = trigger.dataset.tip?.trim();
        if (!text || !trigger.isConnected) return;
        current = trigger;
        const rect = trigger.getBoundingClientRect();
        // Beside the control only while its group stands as a column, as the rail does on wide windows.
        const group = trigger.closest<HTMLElement>("[data-tip-side]");
        const column = group && group.offsetHeight > group.offsetWidth;
        if (group?.dataset.tipSide === "end" && column) {
          setShown({ text, left: rect.right + GAP, top: rect.top + rect.height / 2, side: "end" });
          return;
        }
        // Below the control unless that would leave the window.
        const below = rect.bottom + 40 < innerHeight;
        setShown({
          text,
          left: rect.left + rect.width / 2,
          top: below ? rect.bottom + GAP : rect.top - GAP,
          side: below ? "below" : "above",
        });
      }, delay);
    };
    const leave = () => {
      clearTimeout(showing);
      // One pending hide at a time, so a stale one never closes a tooltip shown later.
      clearTimeout(hiding);
      if (current) hiding = setTimeout(hide, HIDE_MS);
    };
    const over = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      if (box.current?.contains(event.target as Node)) {
        clearTimeout(hiding);
        return;
      }
      const trigger = tipOf(event.target);
      if (trigger) show(trigger, current ? 0 : SHOW_MS);
      // A tooltip for the focused control stays until focus moves. Otherwise this one, or one still waiting, goes.
      else if (!(current && document.activeElement === current)) leave();
    };
    const focus = (event: FocusEvent) => {
      const trigger = tipOf(event.target);
      // Only keyboard focus shows it. A click focuses the button too, and the tooltip would then cover the result.
      // A box that explains the field inside it stays quiet while someone types there.
      if (trigger === event.target && trigger?.matches(":focus-visible")) show(trigger, 0);
      else if (current) hide();
    };
    const key = (event: KeyboardEvent) => {
      if (!current) return;
      if (event.key === "Escape") {
        // This Escape only closes the tooltip. Listeners on the window, such as Focus, never see it.
        event.stopPropagation();
        hide();
      } else if (event.key === "Enter" || event.key === " ") {
        // The control is changing, so its old name would be wrong.
        hide();
      }
    };
    /** A control whose words changed with the press says the new ones. */
    const pressed = (event: MouseEvent) => {
      const trigger = tipOf(event.target);
      if (trigger?.dataset.tipLive === undefined) return;
      requestAnimationFrame(() => {
        if (trigger.matches(":hover, :focus-visible")) show(trigger, 0);
      });
    };
    document.addEventListener("click", pressed);
    document.addEventListener("pointerover", over);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", leave);
    document.addEventListener("keydown", key);
    // A tooltip that no longer sits next to its control would point at the wrong thing.
    // Only a scroll that moves the control counts, not one inside a text field or another panel.
    const scrolled = (event: Event) => {
      const target = event.target;
      if (current && (target === document || (target instanceof Node && target.contains(current)))) hide();
    };
    addEventListener("scroll", scrolled, { capture: true, passive: true });
    addEventListener("resize", hide);
    document.addEventListener("pointerdown", hide);
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      document.documentElement.removeEventListener("pointerleave", leave);
      clearTimeout(showing);
      clearTimeout(hiding);
      document.removeEventListener("click", pressed);
      document.removeEventListener("pointerover", over);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", leave);
      document.removeEventListener("keydown", key);
      removeEventListener("scroll", scrolled, { capture: true });
      removeEventListener("resize", hide);
      document.removeEventListener("pointerdown", hide);
    };
  }, []);

  // Show it in the top layer, then keep it inside the window once its width is known.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    if (native) {
      if (shown && !element.matches(":popover-open")) element.showPopover();
      if (!shown && element.matches(":popover-open")) element.hidePopover();
    }
    if (!shown || shown.side === "end") return;
    const half = element.offsetWidth / 2;
    const left = Math.min(Math.max(shown.left, half + GAP), innerWidth - half - GAP);
    element.style.left = `${left}px`;
  }, [shown, native]);

  // The control's own name already says this, so screen readers would hear it twice.
  return (
    <div
      ref={box}
      className="tooltip"
      aria-hidden="true"
      popover={native ? "manual" : undefined}
      hidden={native ? undefined : !shown}
      data-side={shown?.side}
      style={shown ? { left: shown.left, top: shown.top } : undefined}
    >
      {shown?.text}
    </div>
  );
}
