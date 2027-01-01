import { useEffect } from "react";
import type { CellValue, Field, Row } from "../../model.ts";
import { DAY, isoDay } from "../../view/calendar-math.ts";
import { dayRangeCell } from "../../view/range-create.ts";
import { msAt, type Scale, xOf } from "../../view/timeline-math.ts";
import { scrollTopFor } from "../../view/window.ts";
import { useDatabaseUI } from "../context.tsx";

/** The dates of a new item from `from` to `to` (days in ms): in two fields, or as a range in one. */
export function spanValues(
  start: Field,
  end: Field | undefined,
  from: number,
  to: number,
): Readonly<Record<string, CellValue>> {
  return end && end.id !== start.id
    ? { [start.id]: isoDay(from), [end.id]: isoDay(to) }
    : { [start.id]: dayRangeCell(from, to) };
}

/** Options of {@link useNewBar}. */
export interface NewBarOptions {
  readonly scroller: HTMLElement | null;
  readonly scale: Scale;
  readonly today: number;
  readonly sign: 1 | -1;
  /** The part of the scroller that shows days, and its height without the axis. */
  readonly view: { readonly width: number; readonly height: number };
  readonly rowSize: number;
  readonly startField: Field | undefined;
  readonly endField: Field | undefined;
  /** The place of a row among the lines, and its first day. */
  readonly find: (
    rowId: string,
  ) => { readonly index: number; readonly row: Row; readonly start: number } | null;
  /** The new item is on the screen. */
  readonly onShow: (row: Row, bar: HTMLElement) => void;
}

/** What the scroller shows, and how days and lines lie in it. */
type BarPlace = Pick<NewBarOptions, "scale" | "sign" | "view" | "rowSize">;

/** Scrolls as little as it takes to see the line of an item and its first day. */
export function scrollToBar(
  scroller: HTMLElement,
  { scale, sign, view, rowSize }: BarPlace,
  { index, start }: { readonly index: number; readonly start: number },
): void {
  scroller.scrollTop = scrollTopFor(index, {
    scrollTop: scroller.scrollTop,
    viewport: view.height,
    rowSize,
  });
  const x = xOf(scale, start);
  const left = Math.abs(scroller.scrollLeft);
  if (x < left || x + scale.pxPerDay > left + view.width)
    scroller.scrollLeft = sign * Math.max(0, x - view.width / 2);
}

/** Scrolls to the first item when none is in sight; a line that is not an item is null. */
export function showABar(
  scroller: HTMLElement,
  place: BarPlace,
  lines: readonly ({ readonly start: number; readonly end: number } | null)[],
): void {
  const { scale, view, rowSize } = place;
  const top = scroller.scrollTop;
  const from = Math.abs(scroller.scrollLeft);
  const seen = lines.some(
    (line, i) =>
      line !== null &&
      (i + 1) * rowSize > top &&
      i * rowSize < top + view.height &&
      xOf(scale, line.end + DAY) > from &&
      xOf(scale, line.start) < from + view.width,
  );
  const index = lines.findIndex((line) => line !== null);
  const first = lines[index];
  if (!seen && first) scrollToBar(scroller, place, { index, start: first.start });
}

/** An item made with the New button stands on today, or in the middle of what is shown, and opens to be named. */
export function useNewBar(o: NewBarOptions): void {
  const { pendingRow, setPendingRow, placeNew } = useDatabaseUI();
  const { scroller, scale, today, view, startField, endField } = o;
  useEffect(() => {
    if (!startField) return;
    placeNew.current = () => {
      const left = Math.abs(scroller?.scrollLeft ?? 0);
      const at = xOf(scale, today);
      const seen = at >= left && at + scale.pxPerDay <= left + view.width;
      const day = seen ? today : msAt(scale, left + view.width / 2);
      return spanValues(startField, endField, day, day);
    };
    return () => {
      placeNew.current = null;
    };
  }, [placeNew, scroller, scale, today, view.width, startField, endField]);
  // Every render until it is there: scrolling to its line draws it first.
  useEffect(() => {
    const found = pendingRow ? o.find(pendingRow) : null;
    if (!found || !scroller || !pendingRow) return;
    scrollToBar(scroller, o, found);
    const bar = scroller.querySelector<HTMLElement>(`[data-event="${CSS.escape(pendingRow)}"]`);
    if (!bar) return;
    setPendingRow(null);
    bar.focus({ preventScroll: true }); // where the focus goes back to when its card closes
    o.onShow(found.row, bar);
  });
}

/** How far the days moved in the scroller when its first day changed (an item was put before it). */
export const originShift = (scale: Scale, before: number): number =>
  ((before - scale.origin) / DAY) * scale.pxPerDay;
