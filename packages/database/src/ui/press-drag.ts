/** Pixels a press may move before it is a drag. */
const THRESHOLD = 5;
/** Touch: how long a finger must rest before it drags, and how far it may wander meanwhile. */
const HOLD_MS = 350;
const SLOP = 8;
const TOUCHES = ["touchmove", "touchend", "touchcancel"] as const;

/** A pointer position in the viewport. */
export interface PressPoint {
  readonly x: number;
  readonly y: number;
}

/** What {@link followPress} tells its caller. */
export interface PressDrag {
  /** Measure the drag along one axis only (default: any direction). */
  readonly axis?: "x" | "y";
  /**
   * The pressed element is a handle that never scrolls (`touch-action: none`): a finger drags it at once. Everywhere
   * else a finger must rest first, so that a swipe still scrolls.
   */
  readonly handle?: boolean;
  /** The press became a drag. */
  readonly onStart?: () => void;
  /** The pointer moved (only once it is a drag). */
  readonly onMove?: (at: PressPoint) => void;
  /** Runs every animation frame of the drag with the last position and the ms since the previous one (autoscroll). */
  readonly onFrame?: (at: PressPoint, elapsed: number) => void;
  /** The press ended. `moved`: it was a drag; `apply`: released (not canceled by `Esc`, the browser or a scroll). */
  readonly onEnd: (end: { readonly moved: boolean; readonly apply: boolean }) => void;
}

/**
 * Follow one pointer press to its end: the mouse and the pen drag after 5 px, a finger after resting 350 ms (so the
 * page still scrolls under a swipe), `Esc` cancels without also leaving the block, and the browser taking the pointer
 * over cancels too. One implementation for every drag that starts from content, so they cannot drift apart.
 */
export function followPress(
  win: Window,
  press: {
    readonly clientX: number;
    readonly clientY: number;
    readonly pointerType: string;
    readonly timeStamp?: number;
    readonly pointerId?: number;
    readonly target?: EventTarget | null;
  },
  drag: PressDrag,
): void {
  const from: PressPoint = { x: press.clientX, y: press.clientY };
  let at = from;
  let moved = false;
  let done = false;
  /** A finger that has to rest first. */
  const rests = press.pointerType === "touch" && drag.handle !== true;
  let armed = !rests;
  let hold = 0;
  let raf = 0;
  let last = 0;
  const travelled = (): number => {
    const dx = Math.abs(at.x - from.x);
    const dy = Math.abs(at.y - from.y);
    return armed && drag.axis === "x" ? dx : armed && drag.axis === "y" ? dy : Math.hypot(dx, dy);
  };
  // Once a finger drags, neither native scrolling nor the long-press menu may take it over. The browser has to know from
  // the start of the touch that somebody may say so: a listener that comes later is not always asked.
  const block = (e: Event): void => {
    if (armed && e.cancelable) e.preventDefault();
  };
  const arm = (): void => {
    win.clearTimeout(hold);
    armed = true;
    win.navigator.vibrate?.(10);
  };
  const frame = (): void => {
    const now = win.performance.now();
    drag.onFrame?.(at, now - last);
    last = now;
    raf = win.requestAnimationFrame(frame);
  };
  /** Another finger, or the last word of the one before: its moves are not part of this press. */
  const other = (e: PointerEvent): boolean =>
    press.pointerId !== undefined && e.pointerId !== undefined && e.pointerId !== press.pointerId;
  const move = (e: PointerEvent): void => {
    if (other(e)) return;
    at = { x: e.clientX, y: e.clientY };
    // On a busy page the timer comes after the move it should have come before, or before a move that is older than it:
    // the events' own times decide.
    if (rests && !moved && press.timeStamp) {
      if (e.timeStamp - press.timeStamp >= HOLD_MS) {
        if (!armed) arm();
      } else if (Math.hypot(at.x - from.x, at.y - from.y) > SLOP) {
        finish(false);
        return;
      }
    }
    if (!armed) {
      if (travelled() > SLOP) finish(false); // moved before the hold: it is a scroll
      return;
    }
    follow();
  };
  const follow = (): void => {
    if (!moved) {
      if (travelled() <= THRESHOLD) return;
      moved = true;
      drag.onStart?.();
      if (drag.onFrame) {
        last = win.performance.now();
        raf = win.requestAnimationFrame(frame);
      }
    }
    drag.onMove?.(at);
  };
  const finish = (apply: boolean): void => {
    done = true;
    win.clearTimeout(hold);
    win.cancelAnimationFrame(raf);
    win.removeEventListener("touchmove", block);
    // The long-press menu can arrive just after the finger lifts.
    win.setTimeout(() => win.removeEventListener("contextmenu", block, true), 400);
    win.removeEventListener("pointermove", move);
    win.removeEventListener("pointerup", up);
    win.removeEventListener("pointercancel", cancel);
    win.removeEventListener("keydown", key, true);
    for (const type of TOUCHES) finger.removeEventListener(type, touch);
    if (moved && apply) drag.onFrame?.(at, 0); // a quick release lands where the pointer is, not where the last frame saw it
    drag.onEnd({ moved, apply });
  };
  // Engines drop or merge the moves of a quick drag: the release itself says where it ended.
  const up = (e: PointerEvent): void => {
    if (other(e)) return;
    if (e.clientX !== at.x || e.clientY !== at.y) move(e);
    if (!done) finish(true);
  };
  // A browser whose page was busy no longer asks whether a touch may scroll it: it ends the pointer of a finger that has
  // rested and dragged. The finger is still down and its touch events still come, so they take over.
  const finger = press.target ?? win;
  const touch = (e: Event): void => {
    const t = (e as TouchEvent).changedTouches[0]; // as-ok: listened to for touch events only
    if (t && e.type !== "touchcancel") {
      at = { x: t.clientX, y: t.clientY };
      follow();
    }
    if (e.type !== "touchmove" && !done) finish(moved && e.type === "touchend");
  };
  const cancel = (e: PointerEvent): void => {
    if (other(e)) return;
    if (rests && armed) for (const type of TOUCHES) finger.addEventListener(type, touch);
    else finish(false);
  };
  const key = (e: KeyboardEvent): void => {
    if (e.key !== "Escape") return;
    e.stopPropagation(); // the block's Esc ladder must not also fire
    e.preventDefault();
    if (moved) releaseIsNoClick(win, other);
    finish(false);
  };
  if (press.pointerType === "touch") {
    win.addEventListener("touchmove", block, { passive: false });
    win.addEventListener("contextmenu", block, true);
    if (rests) hold = win.setTimeout(arm, HOLD_MS);
  }
  win.addEventListener("pointermove", move);
  win.addEventListener("pointerup", up);
  win.addEventListener("pointercancel", cancel);
  win.addEventListener("keydown", key, true);
}

/**
 * A drag canceled with `Esc` ends while the button is still down: the click its release makes would open what was
 * dragged, however long after the key it comes.
 */
function releaseIsNoClick(win: Window, other: (e: PointerEvent) => boolean): void {
  const eat = (e: Event): void => {
    e.stopPropagation();
    e.preventDefault();
  };
  const over = (e: PointerEvent): void => {
    if (other(e)) return;
    win.removeEventListener("pointerup", over, true);
    win.removeEventListener("pointercancel", over, true);
    if (e.type !== "pointerup") return;
    win.addEventListener("click", eat, true);
    afterClick(win, () => win.removeEventListener("click", eat, true));
  };
  win.addEventListener("pointerup", over, true);
  win.addEventListener("pointercancel", over, true);
}

/** How long the click of a press can take to come (ms): that of a finger is sent well after the finger has left. */
const CLICK_MS = 700;

/** Run `done` once the click of the press that just ended has come or no longer can: at the next press, key or a while. */
function afterClick(win: Window, done: () => void): void {
  const end = (): void => {
    win.removeEventListener("pointerdown", end, true);
    win.removeEventListener("keydown", end, true);
    win.removeEventListener("click", clicked, true);
    win.clearTimeout(timer);
    done();
  };
  // Everyone who listens for the click sees the flag first.
  const clicked = (): void => void win.setTimeout(end, 0);
  const timer = win.setTimeout(end, CLICK_MS);
  win.addEventListener("pointerdown", end, true);
  win.addEventListener("keydown", end, true);
  win.addEventListener("click", clicked, true);
}

/** A flag that stays true for the click that ends a drag, so that click does nothing else. */
export function swallowClick(win: Window, flag: { current: boolean }): void {
  flag.current = true;
  afterClick(win, () => {
    flag.current = false;
  });
}
