import { useCoarsePointer } from "./use-coarse-pointer.ts";

/** The shorter side of a screen that is held in one hand is below this (a small tablet begins at 744). */
const PHONE = 600;

/**
 * Is this a phone: a finger on a small screen, whichever way it is held? Menus and popovers open as sheets there. The
 * size of the screen decides, not that of the window, so the keyboard and a rotation change nothing.
 */
export function usePhone(): boolean {
  const win = typeof window === "undefined" ? null : window;
  const coarse = useCoarsePointer(win);
  return coarse && win !== null && Math.min(win.screen.width, win.screen.height) < PHONE;
}
