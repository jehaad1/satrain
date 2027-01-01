import { useCallback, useEffect, useRef, useState } from "react";
import { autoscrollStep, scrollParent, scrollSideways } from "../geometry/autoscroll.ts";
import { type GridLine, lineAt } from "../geometry/table-grid.ts";
import { fingerRest } from "./finger-rest.ts";
import type { Axis } from "./line-menu.ts";

/** A press that moves less than this (px) is a click; a finger is less steady than a mouse. */
const THRESHOLD = 4;
const TOUCH_THRESHOLD = 8;
/** A press that ends this far (px) from where it began is no click on the handle. */
const AWAY = 24;

/** The reorder gesture in progress. */
export interface LineDrag {
  readonly axis: Axis;
  readonly from: number;
  /** How many lines go along. */
  readonly count: number;
  /** Index the line would land on. */
  readonly to: number;
  /** How far the pointer has carried the line from where it was picked up (viewport px along the axis). */
  readonly offset: number;
}

/** Options of {@link useLineDrag}. */
export interface LineDragOptions {
  readonly enabled: boolean;
  /** Called when a grip is clicked, not dragged. */
  readonly onClick: (axis: Axis, index: number, grip: HTMLElement, extend: boolean) => void;
  readonly onDrop: (axis: Axis, from: number, to: number, count: number) => void;
  /** The lines a handle stands for: its own, or all the selected ones when it is on one of them. */
  readonly picked: (axis: Axis, index: number) => { readonly from: number; readonly count: number };
  /** The measured lines of an axis as they are now (logical order). */
  readonly lines: (axis: Axis) => readonly GridLine[];
  /** The table element: its scroller follows a column dragged to the side, the page a row dragged to the edge. */
  readonly table: () => HTMLElement | null;
}

/**
 * Dragging a row or column grip: a click selects and opens the menu, a drag past a few pixels reorders. The landing
 * index is the line under the pointer, read from the grid as it is now, so the page and a wide table can scroll during
 * the drag. A finger rests first, and the line lifts to say so; without that it scrolls the page and changes nothing.
 * `Esc`, a second finger or losing the window cancels.
 */
export function useLineDrag({ enabled, onClick, onDrop, picked, lines, table }: LineDragOptions): {
  readonly drag: LineDrag | null;
  readonly start: (axis: Axis, index: number, e: React.PointerEvent<HTMLElement>) => void;
} {
  const [drag, setDrag] = useState<LineDrag | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  const start = useCallback(
    (axis: Axis, index: number, e: React.PointerEvent<HTMLElement>) => {
      const grip = e.currentTarget;
      const win = grip.ownerDocument.defaultView;
      if (!win || e.button !== 0 || !e.isPrimary) return;
      e.preventDefault(); // keep the editor's selection until the gesture decides what it is
      stop.current?.();
      const id = e.pointerId;
      const threshold = e.pointerType === "touch" ? TOUCH_THRESHOLD : THRESHOLD;
      const along = (at: { clientX: number; clientY: number }): number =>
        axis === "column" ? at.clientX : at.clientY;
      const origin = along(e);
      const extend = e.shiftKey;
      const { from, count } = picked(axis, index);
      const lineStart = lines(axis)[from]?.start ?? origin;
      const el = table();
      const scroller = el ? scrollParent(el) : null;
      let last = { clientX: e.clientX, clientY: e.clientY };
      let moved = false;
      let to = from;
      let frame = 0;
      let then = 0;
      const show = (): void => {
        to = lineAt(lines(axis), along(last));
        if (to < 0 || (to >= from && to < from + count)) to = from;
        // Where the line is now may have scrolled away under the pointer: measure the way from there.
        const shifted = (lines(axis)[from]?.start ?? lineStart) - lineStart;
        setDrag({ axis, from, count, to, offset: along(last) - origin - shifted });
      };
      const tick = (now: number): void => {
        const dt = then ? now - then : 16;
        then = now;
        if (axis === "row")
          autoscrollStep(scroller, win, last.clientY, dt, win.innerHeight, origin);
        else scrollSideways(el?.parentElement ?? null, last.clientX);
        show();
        frame = win.requestAnimationFrame(tick);
      };
      const move = (ev: PointerEvent): void => {
        if (ev.pointerId !== id) return;
        last = { clientX: ev.clientX, clientY: ev.clientY };
        if (moved) return;
        if (!rest.rested(ev)) {
          if (way() >= threshold) finish(false); // it scrolls
          return;
        }
        if (Math.abs(along(ev) - origin) < threshold) return;
        moved = true;
        frame = win.requestAnimationFrame(tick);
      };
      const way = (): number => Math.hypot(last.clientX - e.clientX, last.clientY - e.clientY);
      const rest = fingerRest(win, e, () => {
        if (!moved) show();
      });
      const finish = (apply: boolean): void => {
        rest.end();
        win.cancelAnimationFrame(frame);
        for (const [name, fn] of events) win.removeEventListener(name, fn as EventListener, true);
        stop.current = null;
        if (moved && apply) show();
        setDrag(null);
        if (!apply) return;
        if (!moved && way() < AWAY) onClick(axis, index, grip, extend);
        else if (to !== from) onDrop(axis, from, to, count);
      };
      const events: readonly (readonly [string, (ev: never) => void])[] = [
        ["pointermove", move],
        ["pointerup", (ev: PointerEvent) => ev.pointerId === id && finish(true)],
        ["pointercancel", (ev: PointerEvent) => ev.pointerId === id && finish(false)],
        ["pointerdown", () => finish(false)],
        ["blur", () => finish(false)],
        [
          "keydown",
          (ev: KeyboardEvent) => {
            if (ev.key !== "Escape") return;
            ev.stopPropagation();
            ev.preventDefault();
            finish(false);
          },
        ],
      ];
      for (const [name, fn] of events) win.addEventListener(name, fn as EventListener, true); // as-ok: each handles its own event
      stop.current = () => finish(false);
    },
    [lines, picked, onClick, onDrop, table],
  );
  return { drag: enabled ? drag : null, start };
}
