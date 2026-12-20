/**
 * Move focus to a nearby place when an action removed the control that had it. Without this, keyboard users start
 * again from the top of the page. Does nothing while focus stays on a control.
 */
export function rescueFocus(find: () => HTMLElement | null | undefined, frames = 10): void {
  requestAnimationFrame(() => {
    const held = document.activeElement;
    // The control may disappear a few frames after the action finishes.
    if (!held || held === document.body) find()?.focus();
    else if (frames > 0) rescueFocus(find, frames - 1);
  });
}
