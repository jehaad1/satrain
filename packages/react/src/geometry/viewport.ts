import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

/** The visual viewport as UI docked to the screen edge needs it. */
export interface ViewportState {
  /** Pixels at the bottom of the layout viewport covered by the on-screen keyboard (0 when none or zoomed). */
  readonly keyboardInset: number;
  /**
   * The on-screen keyboard is open over the page. Safari may have moved the page up by itself, so `keyboardInset` can be 0
   * then.
   */
  readonly keyboard: boolean;
  /** Pinch-zoom scale (1 = none). Above 1, hover UI and drag handles stand down. */
  readonly scale: number;
  /** Visual height in CSS px. */
  readonly height: number;
}

/** Server / no-`visualViewport` fallback: nothing covered, not zoomed. */
export const NO_VIEWPORT: ViewportState = {
  keyboardInset: 0,
  keyboard: false,
  scale: 1,
  height: 0,
};

/** Less than this (px) between the page and its visible part is the browser's own bars, not a keyboard. */
const KEYBOARD_MIN = 150;

/** Height of what `position: fixed` is measured against (Safari's `innerHeight` follows the visible part instead). */
export function layoutHeight(win: Window): number {
  return win.document?.scrollingElement?.clientHeight || win.innerHeight;
}

/**
 * Whether scrolling the page also moves it out from under the on-screen keyboard (iOS). Then only docked UI needs room at
 * the end of the page; elsewhere the keyboard does too.
 */
export function scrollsUnderKeyboard(win: Window): boolean {
  return "CSS" in win && CSS.supports("-webkit-touch-callout", "none");
}

/** The page around the frame that `win` stands in, when both are of one origin. */
interface Around {
  readonly win: Window;
  readonly frame: Element;
}

function aroundOf(win: Window): Around | null {
  const frame = win.frameElement; // null for another origin
  const outer = frame?.ownerDocument.defaultView;
  return frame && outer ? { win: outer, frame } : null;
}

/** How much of the frame the on-screen keyboard covers, or null without one: the frame's own window does not know of it. */
function coveredInFrame({ win, frame }: Around): number | null {
  const vv = win.visualViewport;
  if (!vv || !read(win, null).keyboard) return null;
  const end = vv.pageTop - win.scrollY + vv.height; // in Safari boxes count from the top of the visible part
  return Math.max(0, frame.getBoundingClientRect().bottom - end);
}

/** Read the visual viewport of `win` (rounded: sub-pixel jitter must not re-render docked UI). */
export function readViewport(win: Window): ViewportState {
  return read(win, aroundOf(win));
}

function read(win: Window, around: Around | null): ViewportState {
  const vv = win.visualViewport;
  if (!vv) return { ...NO_VIEWPORT, height: win.innerHeight };
  const scale = Math.round(vv.scale * 100) / 100;
  const hidden = layoutHeight(win) - vv.height;
  const under = around && scale <= 1 ? coveredInFrame(around) : null;
  const covered = under ?? hidden - vv.offsetTop;
  return {
    keyboardInset: scale > 1 ? 0 : Math.max(0, Math.round(covered)),
    keyboard: under !== null || (scale <= 1 && hidden > KEYBOARD_MIN),
    scale,
    height: Math.round(vv.height - (under ?? 0)),
  };
}

const same = (a: ViewportState, b: ViewportState): boolean =>
  a.keyboardInset === b.keyboardInset &&
  a.keyboard === b.keyboard &&
  a.scale === b.scale &&
  a.height === b.height;

/** A subscribable, snapshot-stable store over `visualViewport` (resize + scroll) and the window's own resize. */
export function createViewportStore(win: Window): {
  get(): ViewportState;
  subscribe(cb: () => void): () => void;
} {
  const around = aroundOf(win);
  let current = read(win, around);
  return {
    get() {
      const next = read(win, around);
      if (!same(current, next)) current = next;
      return current;
    },
    subscribe(cb) {
      const told: readonly (readonly [EventTarget | null | undefined, string])[] = [
        [win.visualViewport, "resize"],
        [win.visualViewport, "scroll"],
        [win, "resize"],
        [win, "orientationchange"],
        [around?.win.visualViewport, "resize"],
        [around?.win.visualViewport, "scroll"],
        [around?.win, "scroll"],
      ];
      for (const [on, name] of told) on?.addEventListener(name, cb);
      return () => {
        for (const [on, name] of told) on?.removeEventListener(name, cb);
      };
    },
  };
}

/** The visual viewport of the document `el` lives in (re-renders only when inset / scale / height change). */
export function useViewport(win: Window | null | undefined): ViewportState {
  const store = useMemo(() => (win ? createViewportStore(win) : null), [win]);
  return useSyncExternalStore(
    (cb) => store?.subscribe(cb) ?? (() => undefined),
    () => store?.get() ?? NO_VIEWPORT,
    () => NO_VIEWPORT,
  );
}

/** Border-box height of an element, kept current with a `ResizeObserver` (0 until measured). */
export function useBlockSize(el: Element | null): number {
  const [size, setSize] = useState(0);
  useEffect(() => {
    if (!el) return;
    const read = (): void => setSize(Math.round(el.getBoundingClientRect().height));
    read();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);
  return size;
}

/** Rendered block size of an element in pixels (the only place a gesture reads a box). */
export function blockSizeOf(el: Element | null): number {
  return el ? Math.max(1, el.getBoundingClientRect().height) : 1;
}

/**
 * Whether `el` is within `screens` viewport heights above or below the visible area (used to decide that an off-screen
 * nested editor may be unmounted without the observer mounting it again).
 */
export function isNearViewport(el: Element, screens: number): boolean {
  const view = el.ownerDocument.defaultView;
  if (!view) return false;
  const r = el.getBoundingClientRect();
  return r.bottom > -view.innerHeight * screens && r.top < view.innerHeight * (screens + 1);
}

/** The longest a phone takes to move the page for its keyboard. */
const PAN_MS = 320;

/** Run once the browser has moved the page for the keyboard, or has not in the time it takes. Returns the way to stop. */
export function afterPan(win: Window, run: () => void): () => void {
  const view = win.visualViewport;
  const stop = (): void => {
    win.clearTimeout(timer);
    view?.removeEventListener("scroll", done);
  };
  const done = (): void => {
    stop();
    run();
  };
  const timer = win.setTimeout(done, PAN_MS);
  view?.addEventListener("scroll", done);
  return stop;
}
