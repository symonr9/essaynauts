"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useWindow } from "./in-window";

type SlotName = "head" | "tabs" | "tools" | "list" | "top" | "say" | "foot";
/** Names the title of the open window, so the window takes its name from it. */
export const WINDOW_TITLE = "window-title";
type Slots = Partial<Record<SlotName, HTMLElement | null>>;
interface SlotsValue {
  slots: Slots;
  setSlot: (name: SlotName, element: HTMLElement | null) => void;
}
const SlotsContext = createContext<SlotsValue | null>(null);

/** A place that something rendered elsewhere can join. */
export function PageSlot({ name, className = "page-top-slot" }: { name: SlotName; className?: string }) {
  const setSlot = useContext(SlotsContext)?.setSlot;
  const onSlot = useCallback((element: HTMLDivElement | null) => setSlot?.(name, element), [setSlot, name]);
  return <div className={className} ref={onSlot} />;
}

/** Lets a page's tabs and toolbar join the sticky top of the page from wherever they are rendered. */
export function PageSlots({ children }: { children: ReactNode }) {
  const [slots, setSlots] = useState<Slots>({});
  const setSlot = useCallback(
    (name: SlotName, element: HTMLElement | null) =>
      setSlots((now) => (now[name] === element ? now : { ...now, [name]: element })),
    [],
  );
  const value = useMemo(() => ({ slots, setSlot }), [slots, setSlot]);
  return <SlotsContext value={value}>{children}</SlotsContext>;
}

interface PageTopProps {
  /** A back link, on its own row above everything else. */
  back?: ReactNode;
  children?: ReactNode;
}

/**
 * The top of a page, which stays in view while the page scrolls: a back link, the title row, then tabs and a toolbar.
 * Only one belongs on a page.
 */
export function PageTop({ back, children }: PageTopProps) {
  const isInWindow = useWindow() !== null;
  const bar = (
    <div className="page-top-bar">
      {back}
      <PageSlot name="head" />
      {children}
      <PageSlot name="tabs" />
      <PageSlot name="tools" />
    </div>
  );
  // A window has a top of its own.
  return isInWindow ? <InWindowPart slot="top">{bar}</InWindowPart> : <StickyTop>{bar}</StickyTop>;
}

function StickyTop({ children }: { children: ReactNode }) {
  const top = useRef<HTMLDivElement>(null);
  // Scrolling to a focused item leaves room for the top, however tall its tabs, filters or search box make it.
  useEffect(() => {
    const element = top.current;
    if (!element) return;
    const root = document.documentElement;
    const measure = (height: number) => root.style.setProperty("--page-top-size", `${Math.ceil(height)}px`);
    measure(element.getBoundingClientRect().height);
    const observer = new ResizeObserver(([entry]) =>
      measure(entry?.borderBoxSize[0]?.blockSize ?? element.offsetHeight),
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--page-top-size");
    };
  }, []);
  return (
    <div className="page-top" ref={top}>
      {children}
    </div>
  );
}

/** Where a list shows its count and its Select button: beside the search, or beside the heading above the list. */
export function ListSlot() {
  return <PageSlot name="list" className="list-slot" />;
}

/** Show these in the sticky top of the page. Without one, they stay where they are. */
export function InPageTop({ slot = "tools", children }: { slot?: SlotName; children: ReactNode }) {
  const target = useContext(SlotsContext)?.slots[slot];
  return target ? createPortal(children, target) : children;
}

/**
 * A part of an item that stands in a fixed place in its window: what an action did ("say") or its actions ("foot"). On a
 * page of its own the part stays where it is written.
 */
export function InWindowPart({ slot, children }: { slot: "top" | "say" | "foot"; children: ReactNode }) {
  const isInWindow = useWindow() !== null;
  const target = useContext(SlotsContext)?.slots[slot];
  if (!isInWindow) return children;
  return target ? createPortal(children, target) : null;
}
