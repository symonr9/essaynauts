"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { isWriting, readAgain, writesSoFar } from "./changes";
import { Button, Dialog, useLeave } from "./controls";
import { WindowContext } from "./in-window";
import { UNDER, usePageAddress, WindowAddress } from "./page-address";
import { PageSlot, PageSlots, WINDOW_TITLE } from "./page-top";
import { rescueFocus, SLOW_LIST } from "./rescue-focus";
import { Toasts } from "./toast";
import { passOver, placeName } from "./trail";

/** The path that takes the place of the one shown now, so the way back stays as long as it was. */
let replacing: string | null = null;

/** Show another item in place of this one, such as the Note that a form just saved. */
export function useReplace(): (path: string) => void {
  const router = useRouter();
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => void (isHere.current = false);
  }, []);
  return useCallback(
    (path) => {
      // The reader went Back while it was saved, so the address is another page's now.
      if (!isHere.current) return;
      replacing = path;
      passOver();
      router.replace(path);
    },
    [router],
  );
}

const DEPTH = "essaynautsDepth";

/**
 * How many steps back the page under the window is. Each entry in the browser's history holds its own number and the
 * address of that page, so Back and Forward keep both right.
 */
function useDepth(isOpen: boolean): number {
  const path = usePathname();
  // The same item with another query is an entry of its own.
  const query = useSearchParams().toString();
  const under = usePageAddress();
  const [depth, setDepth] = useState(0);
  const last = useRef(0);
  useLayoutEffect(() => {
    const state = { ...(window.history.state as Record<string, unknown> | null) };
    const known = state[DEPTH];
    delete state[DEPTH];
    delete state[UNDER];
    const isReplaced = replacing === path;
    replacing = null;
    const next = !isOpen
      ? 0
      : isReplaced
        ? Math.max(1, last.current)
        : typeof known === "number"
          ? known
          : last.current + 1;
    last.current = next;
    // The router keeps its own values beside these. A page of its own, as after a reload, has nothing under it.
    if (isOpen)
      window.history.replaceState(
        { ...state, [DEPTH]: next, [UNDER]: { path: under?.path ?? "/", search: under?.search ?? "" } },
        "",
      );
    else if (!isOpen && known !== undefined) window.history.replaceState(state, "");
    setDepth(next);
  }, [isOpen, path, query, under?.path, under?.search]);
  return depth;
}

/**
 * One item over the page the reader came from. The item has an address of its own, so Back closes the window, and
 * opening that address directly shows the item as a page.
 */
export function ItemWindow({ open, under, children }: { open: boolean; under: string; children: ReactNode }) {
  const path = usePathname();
  const depth = useDepth(open);
  const router = useRouter();
  const search = usePageAddress()?.search;
  const close = useCallback(() => {
    // A reply can come after the reader closed the window or went on to another item.
    if (window.location.pathname !== path) return;
    if (depth > 0 && depth < window.history.length) window.history.go(-depth);
    // Nothing to go back to, so the page under the window is opened by its address.
    else router.push(search ? `${under}?${search}` : under);
  }, [depth, router, under, search, path]);
  const value = useMemo(() => ({ under, close, hasBefore: depth > 1 }), [under, close, depth]);
  const began = useRef<number | null>(null);
  useEffect(() => {
    if (open) {
      began.current ??= writesSoFar();
      return;
    }
    if (began.current === null) return;
    const isChanged = writesSoFar() !== began.current || isWriting();
    began.current = null;
    if (!isChanged) return;
    readAgain();
    // The item that opened the window may leave the list.
    rescueFocus(() => document.getElementById("content"), SLOW_LIST);
  }, [open]);
  return (
    <Dialog
      isItem
      title={placeName(path) ?? "This item"}
      titleId={WINDOW_TITLE}
      open={open}
      // The page can close it too, and then there is nowhere to go back to.
      onClose={() => open && close()}
    >
      <WindowContext value={value}>
        <PageSlots>
          <WindowAddress>
            <Frame path={path}>{children}</Frame>
          </WindowAddress>
        </PageSlots>
      </WindowContext>
    </Dialog>
  );
}

function Frame({ path, children }: { path: string; children: ReactNode }) {
  const leave = useLeave();
  const body = useRef<HTMLDivElement>(null);
  const shown = useRef(path);
  useEffect(() => {
    if (shown.current === path) return;
    // Another item begins at its top.
    shown.current = path;
    body.current?.scrollTo(0, 0);
    body.current?.focus();
  }, [path]);
  return (
    <>
      <div className="window-head">
        <PageSlot name="top" />
        <Button kind="quiet" icon="close" iconOnly="Close" onClick={leave} />
      </div>
      <div ref={body} className="window-body" tabIndex={-1} data-autofocus="">
        {children}
      </div>
      <PageSlot name="say" className="window-say" />
      <PageSlot name="foot" className="window-foot" />
      <Toasts />
    </>
  );
}
