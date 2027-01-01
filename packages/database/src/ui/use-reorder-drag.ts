import { autoscrollStep, rectOf } from "@satrain/react";
import { useCallback, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { type Lift, lift } from "./drag/lift.ts";
import { followPress, swallowClick } from "./press-drag.ts";

/** Pointer position relative to the body: `x` counts from the inline start (mirrored in RTL), `y` from the top. */
export interface BodyPoint {
  readonly x: number;
  readonly y: number;
}

/** The reorder in progress. */
export interface ReorderState {
  readonly from: number;
  /** Gap the item would land on (0 = before the first, `count` = after the last). */
  readonly gap: number;
}

/** Options of {@link useReorderDrag}. */
export interface ReorderDragOptions {
  /** The positioned body the items live in, and the element that scrolls. */
  readonly body: HTMLElement | null;
  readonly scroller: HTMLElement | null;
  readonly dir: "ltr" | "rtl";
  readonly enabled: boolean;
  /**
   * Map a body point to a gap index (the view knows its geometry: rows, or a grid of cards). `null`: the point is
   * between two places, and the gap stays what it was.
   */
  readonly gapAt: (point: BodyPoint, from: number) => number | null;
  /** The new order is shown from this call on, however slow the store is. */
  readonly onDrop: (from: number, gap: number) => void;
  readonly overlayHost: () => HTMLElement | null;
}

/**
 * Pointer-driven reordering for list-like views: a press that moves 5 px becomes a drag (a plain click still opens the
 * item), the scroller autoscrolls near its edges, `Esc` cancels without also leaving the block, one `onDrop` on release.
 * A finger rests on the item before it drags. Geometry is read only through `rectOf`.
 */
export function useReorderDrag({
  body,
  scroller,
  dir,
  enabled,
  gapAt,
  onDrop,
  overlayHost,
}: ReorderDragOptions): {
  readonly drag: ReorderState | null;
  readonly start: (index: number, e: React.PointerEvent<HTMLElement>) => void;
  /** True for the click that ends a drag. */
  readonly wasDragged: () => boolean;
} {
  const [drag, setDrag] = useState<ReorderState | null>(null);
  const swallow = useRef(false);
  // The view lays itself out again while the drag goes on: always ask the newest one.
  const latest = useRef({ gapAt, onDrop });
  latest.current = { gapAt, onDrop };
  const start = useCallback(
    (index: number, e: React.PointerEvent<HTMLElement>) => {
      const win = body?.ownerDocument.defaultView;
      if (!enabled || !body || !win || e.button !== 0) return;
      if ((e.target as HTMLElement).closest("a,input,textarea,select,button,[role=checkbox]"))
        return;
      let gap = index;
      let copy: Lift | null = null;
      const item = e.currentTarget;
      const row = item.dataset["row"] ?? "";
      let seen: BodyPoint | null = null;
      let pressed: number | undefined = e.clientY;
      const press = { x: e.clientX, y: e.clientY };
      followPress(win, e, {
        onStart: () => {
          copy = lift(item, overlayHost(), press);
        },
        onFrame: (at, elapsed) => {
          copy?.move(at);
          if (!autoscrollStep(scroller, win, at.y, elapsed, win.innerHeight, pressed))
            pressed = undefined;
          const box = rectOf(body);
          const point = {
            x: dir === "rtl" ? box.right - at.x : at.x - box.left,
            y: at.y - box.top,
          };
          // Room was made and the lines changed under a pointer that rests: that alone does not send the item on.
          if (seen?.x === point.x && seen.y === point.y) return;
          seen = point;
          gap = latest.current.gapAt(point, index) ?? gap;
          setDrag((d) => (d?.from === index && d.gap === gap ? d : { from: index, gap }));
        },
        onEnd: ({ moved, apply }) => {
          if (!moved) return;
          swallowClick(win, swallow);
          flushSync(() => {
            if (apply) latest.current.onDrop(index, gap);
            setDrag(null);
          });
          copy?.settle(() => body.querySelector(`[data-row="${CSS.escape(row)}"]`));
        },
      });
    },
    [body, scroller, dir, enabled, overlayHost],
  );
  return { drag: enabled ? drag : null, start, wasDragged: () => swallow.current };
}
