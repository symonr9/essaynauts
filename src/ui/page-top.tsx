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

type SlotName = "head" | "tabs" | "tools" | "list";
type Slots = Partial<Record<SlotName, HTMLElement | null>>;
interface SlotsValue {
  slots: Slots;
  setSlot: (name: SlotName, element: HTMLElement | null) => void;
}
const SlotsContext = createContext<SlotsValue | null>(null);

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
  const setSlot = useContext(SlotsContext)?.setSlot;
  // Stable, so React does not detach and attach the slots on every render.
  const onHead = useCallback((element: HTMLDivElement | null) => setSlot?.("head", element), [setSlot]);
  const onTabs = useCallback((element: HTMLDivElement | null) => setSlot?.("tabs", element), [setSlot]);
  const onTools = useCallback((element: HTMLDivElement | null) => setSlot?.("tools", element), [setSlot]);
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
      <div className="page-top-bar">
        {back}
        <div className="page-top-slot" ref={onHead} />
        {children}
        <div className="page-top-slot" ref={onTabs} />
        <div className="page-top-slot" ref={onTools} />
      </div>
    </div>
  );
}

/** Where a list shows its count and its Select button: beside the search, or beside the heading above the list. */
export function ListSlot() {
  const setSlot = useContext(SlotsContext)?.setSlot;
  const onSlot = useCallback((element: HTMLDivElement | null) => setSlot?.("list", element), [setSlot]);
  return <div className="list-slot" ref={onSlot} />;
}

/** Show these in the sticky top of the page. Without one, they stay where they are. */
export function InPageTop({ slot = "tools", children }: { slot?: SlotName; children: ReactNode }) {
  const target = useContext(SlotsContext)?.slots[slot];
  return target ? createPortal(children, target) : children;
}
