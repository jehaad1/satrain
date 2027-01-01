import { useEffect, useRef } from "react";
import { blockSizeOf } from "../geometry/viewport.ts";

/** A pull down longer than this part of the sheet, or let go at this speed (px/ms), closes it. */
const CLOSE_PART = 0.35;
const FLING = 0.5;

/**
 * Pull a sheet down with a finger. A pull that starts on a list that is scrolled scrolls the list; one that starts at its
 * top (or on anything that does not scroll) takes the sheet with it, and the sheet goes back up unless it was pulled far
 * or let go with speed. The page behind never moves.
 */
export function useSheetDrag(panel: HTMLElement | null, onClose: () => void): void {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!panel) return;
    let start: { x: number; y: number; list: Element | null } | null = null;
    /** `null` until the finger says which of the two it is. */
    let pulling: boolean | null = null;
    let last = { y: 0, at: 0, speed: 0 };
    const move = (y: number): void => {
      panel.style.translate = y > 0 ? `0 ${y}px` : "";
    };
    const reset = (): void => {
      start = null;
      pulling = null;
      panel.removeAttribute("data-dragging");
    };
    const onStart = (e: TouchEvent): void => {
      const touch = e.touches[0];
      if (e.touches.length !== 1 || !touch || !(e.target instanceof Element)) {
        reset();
        return;
      }
      const list = e.target.closest(".satrain-dock-body");
      const scrolls = list !== null && list.scrollHeight > list.clientHeight; // geometry-ok: whether the list scrolls
      start = { x: touch.clientX, y: touch.clientY, list: scrolls ? list : null };
      last = { y: touch.clientY, at: e.timeStamp, speed: 0 };
    };
    const onMove = (e: TouchEvent): void => {
      const touch = e.touches[0];
      if (!start || !touch) return;
      const dy = touch.clientY - start.y;
      if (pulling === null) {
        const sideways = Math.abs(touch.clientX - start.x) > Math.abs(dy);
        if (sideways) {
          reset(); // a slider, a row that scrolls sideways
          return;
        }
        pulling = !start.list || (dy > 0 && start.list.scrollTop <= 0);
        if (pulling) panel.setAttribute("data-dragging", "");
      }
      if (!pulling) return;
      if (e.cancelable) e.preventDefault();
      const dt = Math.max(1, e.timeStamp - last.at);
      last = { y: touch.clientY, at: e.timeStamp, speed: (touch.clientY - last.y) / dt };
      move(dy);
    };
    const onEnd = (e: TouchEvent): void => {
      const pulled = pulling === true && start ? last.y - start.y : 0;
      const fast = last.speed > FLING && e.timeStamp - last.at < 80;
      reset();
      if (pulled <= 0) return;
      if (pulled > blockSizeOf(panel) * CLOSE_PART || fast) close.current();
      else move(0);
    };
    const onCancel = (): void => {
      reset();
      move(0);
    };
    panel.addEventListener("touchstart", onStart, { passive: true });
    panel.addEventListener("touchmove", onMove, { passive: false });
    panel.addEventListener("touchend", onEnd);
    panel.addEventListener("touchcancel", onCancel);
    return () => {
      panel.removeEventListener("touchstart", onStart);
      panel.removeEventListener("touchmove", onMove);
      panel.removeEventListener("touchend", onEnd);
      panel.removeEventListener("touchcancel", onCancel);
    };
  }, [panel]);
}
