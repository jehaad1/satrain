import { durationOf } from "../geometry/flow-of.ts";
import { rectOf } from "../geometry/rect.ts";
import type { Axis } from "./line-menu.ts";

/** The elements that make up line `index`: a row, or the cells of a column. */
function elementsOf(table: HTMLTableElement, axis: Axis, index: number): HTMLElement[] {
  if (axis === "row") {
    const row = table.rows[index];
    return row ? [row] : [];
  }
  return [...table.rows].flatMap((row) => {
    const cell = row.cells[index];
    return cell ? [cell] : [];
  });
}

/**
 * Lines travel to their new place instead of jumping there. Call it before the change; the returned function, called
 * after it, plays the way from the old place of every line to the new one. `from` tells which line a line used to be.
 * The Web Animations run beside the document: no attribute changes, so the editor never sees them.
 */
export function settleLines(
  table: HTMLTableElement,
  axis: Axis,
  from: (index: number) => number | null,
): () => void {
  const start = (el: HTMLElement): number => (axis === "row" ? rectOf(el).top : rectOf(el).left);
  const count = axis === "row" ? table.rows.length : (table.rows[0]?.cells.length ?? 0);
  const before = Array.from({ length: count }, (_, i) => {
    const [el] = elementsOf(table, axis, i);
    return el ? start(el) : 0;
  });
  return () => {
    const duration = durationOf(table);
    if (duration < 1 || typeof table.animate !== "function") return;
    const now = axis === "row" ? table.rows.length : (table.rows[0]?.cells.length ?? 0);
    for (let i = 0; i < Math.min(now, 200); i++) {
      const old = from(i);
      const els = elementsOf(table, axis, i);
      const first = els[0];
      if (!first) continue;
      const was = old === null ? undefined : before[old];
      const delta = was === undefined ? 0 : was - start(first);
      if (old !== null && Math.abs(delta) < 1) continue;
      const frames =
        old === null
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [{ translate: axis === "row" ? `0 ${delta}px` : `${delta}px 0` }, { translate: "0 0" }];
      for (const el of els)
        el.animate(frames, { duration, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    }
  };
}

/** Which line each line used to be after `count` lines from `moved` on went before (or, further down, after) `to`. */
export const movedFrom =
  (moved: number, to: number, count = 1) =>
  (index: number): number => {
    const first = to > moved ? to - count + 1 : to;
    if (index >= first && index < first + count) return moved + index - first;
    if (moved < to) return index >= moved && index < first ? index + count : index;
    return index >= first + count && index < moved + count ? index - count : index;
  };

/** Which line each line used to be after `count` new ones were added at `at` (`null`: it is new). */
export const addedAt =
  (at: number, count: number) =>
  (index: number): number | null =>
    index < at ? index : index < at + count ? null : index - count;
