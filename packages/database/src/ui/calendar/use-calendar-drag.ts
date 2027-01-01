import { useCallback, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { type Lift, lift } from "../drag/lift.ts";
import { followPress, swallowClick } from "../press-drag.ts";

/** Options of {@link useCalendarDrag}. */
export interface CalendarDragOptions {
  readonly enabled: boolean;
  /** Called on drop with the whole days the event moved by. */
  readonly onDrop: (rowId: string, days: number) => void;
  readonly overlayHost: () => HTMLElement | null;
}

/**
 * Pointer dragging of calendar events to another day. Touch needs a press-and-hold (350 ms) before the drag starts, so
 * a swipe still scrolls the month; the event popover remains the other way to reschedule. The day under the pointer
 * comes from `elementsFromPoint` (`data-day` = day start in ms): no layout reads at all. `Esc` cancels.
 */
export function useCalendarDrag({ enabled, onDrop, overlayHost }: CalendarDragOptions): {
  readonly hover: number | null;
  readonly draggingId: string | null;
  readonly start: (rowId: string, day: number, e: React.PointerEvent<HTMLElement>) => void;
  readonly wasDragged: () => boolean;
} {
  const [hover, setHover] = useState<number | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragged = useRef(false);
  const start = useCallback(
    (rowId: string, day: number, e: React.PointerEvent<HTMLElement>) => {
      const win = e.currentTarget.ownerDocument.defaultView;
      if (!enabled || !win || e.button !== 0) return;
      const doc = e.currentTarget.ownerDocument;
      const dayAt = (x: number, y: number): number | null => {
        const cell = doc
          .elementsFromPoint(x, y)
          .find((el) => el instanceof win.HTMLElement && el.dataset["day"] !== undefined) as
          | HTMLElement
          | undefined; // as-ok: filtered by instanceof
        return cell?.dataset["day"] ? Number(cell.dataset["day"]) : null;
      };
      const originDay = dayAt(e.clientX, e.clientY) ?? day;
      const el = e.currentTarget;
      const month = el.closest(".satrain-db-cal-grid");
      const press = { x: e.clientX, y: e.clientY };
      let copy: Lift | null = null;
      let target = originDay;
      followPress(win, e, {
        onStart: () => {
          dragged.current = true;
          copy = lift(el, overlayHost(), press);
          setDraggingId(rowId);
        },
        onMove: (at) => {
          copy?.move(at);
          const hit = dayAt(at.x, at.y);
          if (hit === null) return;
          target = hit;
          setHover(hit);
        },
        onEnd: ({ moved, apply }) => {
          if (moved) swallowClick(win, dragged);
          // Drawn at once, however slow the store is: the copy flies to where the item is now.
          flushSync(() => {
            setHover(null);
            setDraggingId(null);
            if (moved && apply && target !== originDay)
              onDrop(rowId, Math.round((target - originDay) / 86_400_000));
          });
          copy?.settle(() => month?.querySelector(`[data-event="${CSS.escape(rowId)}"]`));
        },
      });
    },
    [enabled, onDrop, overlayHost],
  );
  return { hover, draggingId, start, wasDragged: () => dragged.current };
}
