/**
 * Move focus to a nearby place when an action removed the control that had it. Without this, keyboard users start
 * again from the top of the page. Does nothing while focus stays on a control, except on the one the reader left.
 */
export function rescueFocus(
  find: () => HTMLElement | null | undefined,
  frames = 10,
  /** A control that gets focus back by itself, though the reader has moved on from it. */
  left?: () => HTMLElement | null | undefined,
): void {
  requestAnimationFrame(() => {
    const held = document.activeElement;
    const target = find();
    // Safari does not focus a clicked button. Focus then sits on whatever surrounds it, such as the page.
    const isLeft = held !== target && held !== null && held === left?.();
    const isLost =
      !held || held === document.body || isLeft || (target && held !== target && held.contains(target));
    // The control may disappear a few frames after the action finishes.
    if (isLost) target?.focus();
    // A dialog that is still closing, or a button that is still busy, takes no focus yet.
    const isMissed = isLost && target && document.activeElement !== target;
    if ((!isLost || isMissed) && frames > 0) rescueFocus(find, frames - 1, left);
  });
}

/** About two seconds, for a list that is read again before the button that emptied it leaves. */
export const SLOW_LIST = 120;

/** What the reader can reach now: the last open dialog, or else the whole page. */
export const inFront = (): ParentNode => [...document.querySelectorAll("dialog:modal")].at(-1) ?? document;

/** Focus an element that is about to appear, such as the sidebar after it opens. */
export function focusSoon(selector: string, frames = 10): void {
  requestAnimationFrame(() => {
    const element = inFront().querySelector<HTMLElement>(selector);
    element?.focus();
    // It may be there and still hidden, as in a section that is just opening.
    if ((!element || document.activeElement !== element) && frames > 1) focusSoon(selector, frames - 1);
  });
}
