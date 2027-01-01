import { autoscrollStep, rectOf } from "@satrain/react";
import { useLayoutEffect, useRef, useState } from "react";
import type { Row } from "../../model.ts";
import { type CellRange, carriedBy, rangeOf } from "../../view/cell-range.ts";
import { type CellPos, clampCell } from "../../view/grid-nav.ts";
import { scrollSideways } from "../edge-scroll.ts";
import { followPress } from "../press-drag.ts";
import type { Column } from "./layout.ts";

/** Options of {@link useCellRange}. */
export interface CellRangeOptions {
  readonly active: CellPos;
  readonly body: HTMLElement | null;
  readonly scroller: HTMLElement | null;
  readonly columns: readonly Column[];
  readonly height: number;
  readonly rtl: boolean;
  readonly rows: readonly Row[];
  /** Data row number at an item of the table (group headings are items too). */
  readonly rowAt: (item: number) => number;
}

/**
 * The selected cells of the table: the current cell and the corner across from it. The mouse drags over cells, Shift
 * extends with a press or the arrows. A finger scrolls instead, and its press picks one cell.
 */
export function useCellRange(o: CellRangeOptions): {
  readonly range: CellRange;
  /** The corner across from the current cell (the same cell when only one is selected). */
  readonly head: CellPos;
  readonly many: boolean;
  readonly extend: (to: CellPos | null) => void;
  readonly start: (e: React.PointerEvent<HTMLElement>) => void;
} {
  const [corner, setCorner] = useState<CellPos | null>(null);
  const latest = useRef(o);
  latest.current = o;
  const dims = { rows: o.rows.length, cols: o.columns.length };
  const head = corner ? clampCell(corner, dims) : o.active;
  const range = rangeOf(o.active, head);
  // The rows changed under the selected cells: the same rows somewhere else stay selected. When a sort took them apart
  // only the current cell does, so that no key changes a row that nobody picked.
  const last = useRef({ rows: o.rows, corner, range, active: o.active });
  useLayoutEffect(() => {
    const was = last.current;
    last.current = { rows: o.rows, corner, range, active: o.active };
    if (!corner || was.corner !== corner || was.rows === o.rows) return;
    const by = o.active.row - was.active.row;
    if (!carriedBy(was.rows, o.rows, was.range, by)) setCorner(null);
    else if (by !== 0) setCorner({ row: corner.row + by, col: corner.col });
  });
  const start = (e: React.PointerEvent<HTMLElement>): void => {
    const win = o.body?.ownerDocument.defaultView;
    if (!win || !o.body || e.button !== 0 || e.pointerType === "touch") return;
    const scrollY = { from: e.clientY as number | undefined };
    followPress(win, e, {
      onFrame: (at, elapsed) => {
        const { body, scroller, columns, height, rtl, rowAt } = latest.current;
        if (!body) return;
        if (!autoscrollStep(scroller, win, at.y, elapsed, win.innerHeight, scrollY.from))
          scrollY.from = undefined;
        if (scroller) scrollSideways(scroller, at.x, elapsed);
        const box = rectOf(body);
        const x = rtl ? box.right - at.x : at.x - box.left;
        const col = columns.findIndex((c) => x < c.offset + c.width);
        setCorner({
          row: rowAt(Math.floor((at.y - box.top) / height)),
          col: col < 0 ? columns.length - 1 : col,
        });
      },
      onEnd: ({ moved, apply }) => {
        if (moved && !apply) setCorner(null);
      },
    });
  };
  return {
    range,
    head,
    many: range.top !== range.bottom || range.left !== range.right,
    extend: setCorner,
    start,
  };
}
