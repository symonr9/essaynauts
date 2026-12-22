"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Icon, type IconName } from "./icon";

export interface MenuItem {
  label: string;
  icon?: IconName;
  onSelect: () => void;
  danger?: boolean;
  /** Why the item cannot be used now. The item stays in the list and says so. */
  unavailable?: string;
  /** Start a new group with a separator. */
  divided?: boolean;
}

interface ActionMenuProps {
  /** The trigger's accessible name and tooltip, such as "Actions for Kindred". */
  label: string;
  icon?: IconName;
  items: MenuItem[];
  /** Show text beside the icon. */
  text?: string;
  className?: string;
}

const subscribeNever = () => () => {};
const serverHasNone = () => false;
const supportsPopover = () =>
  typeof HTMLElement !== "undefined" && Object.hasOwn(HTMLElement.prototype, "popover");
const GAP = 4;

/**
 * An overflow menu. Arrow keys, Home and End move between items, Escape closes and returns focus, Tab leaves.
 * Uses the native popover for the top layer and light dismiss where the browser has it,
 * and positions itself from script because anchor positioning is not yet widely available.
 */
export function ActionMenu({ label, icon = "more", items, text, className }: ActionMenuProps) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  /** Keyboard opens move focus to the first item. Pointer opens leave it on the trigger. */
  const enter = useRef(false);
  /** When a key last opened the menu. Some browsers follow Space with a click, which must not close it again. */
  const keyed = useRef(Number.NEGATIVE_INFINITY);
  // The server page has no popover, so hydration starts without one and the browser's answer follows.
  const native = useSyncExternalStore(subscribeNever, supportsPopover, serverHasNone);

  const entries = () => [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };

  /** Place the menu by its trigger. Returns false once the trigger has left the window. */
  const place = () => {
    const element = menu.current;
    const button = trigger.current;
    if (!element || !button) return false;
    const rect = button.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > innerHeight) return false;
    const width = element.offsetWidth;
    const height = element.offsetHeight;
    const below = rect.bottom + GAP + height <= innerHeight || rect.top - GAP - height < 0;
    const left = Math.min(Math.max(GAP, rect.right - width), innerWidth - width - GAP);
    element.style.left = `${left}px`;
    element.style.top = `${below ? rect.bottom + GAP : rect.top - GAP - height}px`;
    return true;
  };

  useLayoutEffect(() => {
    const element = menu.current;
    if (!element) return;
    if (open) {
      if (native && !element.matches(":popover-open")) element.showPopover();
      place();
      if (enter.current) entries()[0]?.focus();
      enter.current = false;
    } else if (native && element.matches(":popover-open")) {
      element.hidePopover();
    }
  }, [open, native]);

  useEffect(() => {
    const element = menu.current;
    if (!element || !native) return;
    // Light dismiss and Escape close the popover without React. Follow it.
    const toggled = (event: Event) => {
      if ((event as ToggleEvent).newState === "closed") setOpen(false);
    };
    element.addEventListener("toggle", toggled);
    return () => element.removeEventListener("toggle", toggled);
  }, [native]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !trigger.current?.contains(target)) close(false);
    };
    const away = () => close(false);
    // Follow the trigger while the page scrolls, and close once it scrolls out of view.
    let frame = 0;
    const follow = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!place()) close(false);
      });
    };
    // Without the native popover, dismiss by hand.
    if (!native) document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    addEventListener("resize", away);
    addEventListener("scroll", follow, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      removeEventListener("resize", away);
      removeEventListener("scroll", follow, { capture: true });
    };
  }, [open, native]);

  const move = (event: React.KeyboardEvent) => {
    const list = entries();
    const current = list.indexOf(document.activeElement as HTMLButtonElement);
    let next: number;
    if (event.key === "ArrowDown") next = (current + 1) % list.length;
    else if (event.key === "ArrowUp") next = (current - 1 + list.length) % list.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = list.length - 1;
    else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    } else if (event.key === "Tab") {
      close(false);
      return;
    } else return;
    event.preventDefault();
    list[next]?.focus();
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        id={`${id}-trigger`}
        className={["button", className].filter(Boolean).join(" ")}
        data-icon-only={text ? undefined : ""}
        aria-label={text ? undefined : label}
        data-tip={text ? undefined : label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={`${id}-menu`}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            enter.current = true;
            keyed.current = performance.now();
            if (open) entries()[0]?.focus();
            else setOpen(true);
          }
        }}
        onClick={() => {
          if (performance.now() - keyed.current < 500) return;
          // Safari does not focus a clicked button. Escape and a closing menu return focus to it, so it needs focus first.
          trigger.current?.focus();
          setOpen(!open);
        }}
      >
        <Icon name={icon} />
        {text}
      </button>
      <div
        ref={menu}
        id={`${id}-menu`}
        className="menu"
        role="menu"
        aria-labelledby={`${id}-trigger`}
        popover={native ? "auto" : undefined}
        hidden={native ? undefined : !open}
        onKeyDown={move}
        onPointerMove={(event) => {
          const item = (event.target as Element).closest<HTMLElement>('[role="menuitem"]');
          if (item && document.activeElement !== item) item.focus({ preventScroll: true });
        }}
      >
        {/* Items exist only while open, so their reasons are never read or found out of context. */}
        {open &&
          items.map((item, index) => (
            <div key={item.label} role="none" className="menu-group">
              {item.divided && <hr aria-hidden="true" />}
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                data-kind={item.danger ? "danger" : undefined}
                aria-disabled={item.unavailable ? true : undefined}
                aria-describedby={item.unavailable ? `${id}-why-${index}` : undefined}
                onClick={() => {
                  if (item.unavailable) return;
                  close();
                  item.onSelect();
                }}
              >
                {item.icon ? <Icon name={item.icon} /> : <span className="icon" aria-hidden="true" />}
                <span>{item.label}</span>
              </button>
              {item.unavailable && (
                <span id={`${id}-why-${index}`} className="menu-why small quiet">
                  {item.unavailable}
                </span>
              )}
            </div>
          ))}
      </div>
    </>
  );
}
