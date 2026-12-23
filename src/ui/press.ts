/** Some browsers never report the end of a press on a scrollbar, so waiting stops here. */
const LONGEST = 2000;
/** On a touch screen the click can follow a little after the finger lifts. */
const CLICK = 50;

let isPressed = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let waiting: (() => void)[] = [];

function release() {
  isPressed = false;
  const ready = waiting;
  waiting = [];
  for (const go of ready) go();
}
function releaseIn(delay: number) {
  clearTimeout(timer);
  timer = setTimeout(release, delay);
}

if (typeof window !== "undefined") {
  // Capture, so a control that stops the event is still noticed.
  const options = { capture: true, passive: true };
  window.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 0) return;
      isPressed = true;
      releaseIn(LONGEST);
    },
    options,
  );
  for (const end of ["pointerup", "pointercancel"]) {
    window.addEventListener(end, () => isPressed && releaseIn(CLICK), options);
  }
}

/**
 * Wait for a press to end. Content that arrives in the middle of one can move the control away, and browsers then drop
 * the click.
 */
export const afterPress = () =>
  isPressed ? new Promise<void>((resolve) => waiting.push(resolve)) : Promise.resolve();
