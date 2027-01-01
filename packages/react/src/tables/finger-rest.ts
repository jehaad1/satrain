/** A finger rests this long before it drags (ms): the handles of a table stand where a thumb scrolls. */
const HOLD_MS = 350;

/** What {@link fingerRest} tells about one press. */
export interface FingerRest {
  /** May this press drag by now? A mouse always may. */
  readonly rested: (ev: Event) => boolean;
  /** The press is over. */
  readonly end: () => void;
}

/**
 * One press on a handle of the table: a finger that moves at once scrolls the page, one that rests first drags, and then
 * the page under it stays. `onRest` runs while it rests, so that something can show that the drag is on.
 */
export function fingerRest(
  win: Window,
  press: { readonly pointerType: string; readonly timeStamp: number },
  onRest?: () => void,
): FingerRest {
  if (press.pointerType !== "touch") return { rested: () => true, end: () => undefined };
  let armed = false;
  /** By the times of the events: a timer of a busy page comes late. */
  const rested = (ev: Event): boolean => {
    armed ||= ev.timeStamp - press.timeStamp >= HOLD_MS;
    return armed;
  };
  const block = (ev: TouchEvent): void => {
    if (rested(ev) && ev.cancelable) ev.preventDefault();
  };
  const timer = win.setTimeout(() => {
    armed = true;
    win.navigator.vibrate?.(10);
    onRest?.();
  }, HOLD_MS);
  win.addEventListener("touchmove", block, { capture: true, passive: false });
  return {
    rested,
    end: () => {
      win.clearTimeout(timer);
      win.removeEventListener("touchmove", block, true);
    },
  };
}
