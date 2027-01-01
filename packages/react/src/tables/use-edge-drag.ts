import { useCallback, useEffect, useRef, useState } from "react";
import { fingerRest } from "./finger-rest.ts";
import type { Axis } from "./line-menu.ts";

const THRESHOLD = 4;
const TOUCH_THRESHOLD = 8;
/** Most lines one drag may add (the command clamps to the same number). */
export const MAX_ADD = 50;

/** The edge-handle gesture in progress: `count > 0` adds that many lines, `< 0` removes that many EMPTY ones. */
export interface EdgeDrag {
  readonly axis: Axis;
  readonly count: number;
}

/** Options of {@link useEdgeDrag}. */
export interface EdgeDragOptions {
  /** Size of one new line in px (average of the existing ones). */
  readonly unit: (axis: Axis) => number;
  /** How many empty lines the end of the table has: no more than these can be taken away. */
  readonly spare?: (axis: Axis) => number;
  /** The same as a number of lines that includes one that always stays (used when `spare` is missing). */
  readonly size?: (axis: Axis) => number;
  /** Direction of the table: columns grow toward the left in RTL. */
  readonly rtl: boolean;
  /** A click (no drag) or a drag that ended on `count` lines. */
  readonly onCommit: (axis: Axis, count: number) => void;
}

/**
 * The "+" bars at the end of a table: a click adds one line, dragging outward adds as many as the pointer traveled
 * (snapped to the size of a line, with a live preview), dragging back inward removes empty trailing lines. One drag is
 * one transaction. A finger rests first; without that it scrolls and adds nothing. `Esc`, a second finger or losing the
 * window cancels.
 */
export function useEdgeDrag({ unit, spare, size: kept, rtl, onCommit }: EdgeDragOptions): {
  readonly drag: EdgeDrag | null;
  readonly start: (axis: Axis, e: React.PointerEvent<HTMLElement>) => void;
} {
  const [drag, setDrag] = useState<EdgeDrag | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  const start = useCallback(
    (axis: Axis, e: React.PointerEvent<HTMLElement>) => {
      const win = e.currentTarget.ownerDocument.defaultView;
      if (!win || e.button !== 0 || !e.isPrimary) return;
      e.preventDefault();
      stop.current?.();
      const id = e.pointerId;
      const threshold = e.pointerType === "touch" ? TOUCH_THRESHOLD : THRESHOLD;
      const rest = fingerRest(win, e);
      const origin = axis === "column" ? e.clientX : e.clientY;
      const sign = axis === "column" && rtl ? -1 : 1;
      const size = Math.max(8, unit(axis));
      const least = -(spare?.(axis) ?? Math.max(0, (kept?.(axis) ?? 1) - 1));
      let moved = false;
      let count = 0;
      const move = (ev: PointerEvent): void => {
        if (ev.pointerId !== id) return;
        const delta = ((axis === "column" ? ev.clientX : ev.clientY) - origin) * sign;
        if (!moved && Math.abs(delta) < threshold) return;
        if (!rest.rested(ev)) {
          finish(false);
          return;
        }
        moved = true;
        const next = Math.max(least, Math.min(MAX_ADD, Math.round(delta / size)));
        if (next === count) return;
        count = next;
        setDrag({ axis, count });
      };
      const finish = (apply: boolean): void => {
        rest.end();
        for (const [name, fn] of events) win.removeEventListener(name, fn as EventListener, true);
        stop.current = null;
        setDrag(null);
        if (!apply) return;
        if (!moved) onCommit(axis, 1);
        else if (count !== 0) onCommit(axis, count);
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
    [unit, spare, kept, rtl, onCommit],
  );
  return { drag, start };
}
