import type { SatrainEditor } from "@satrain/core";
import { type CSSProperties, type MouseEvent, useLayoutEffect, useRef } from "react";
import { fixedShift } from "../geometry/fixed-shift.ts";
import type { GridBox, GridLine, TableGrid } from "../geometry/table-grid.ts";
import { Icon } from "../ui/icon.tsx";
import { band, LineGhost } from "./line-ghost.tsx";
import type { Axis } from "./line-menu.ts";
import type { CellPlace } from "./use-active-table.ts";
import type { EdgeDrag } from "./use-edge-drag.ts";
import type { LineDrag } from "./use-line-drag.ts";

/** Safari takes the focus from the text for a press on a button, and on a phone the handles leave with it. */
const keepFocus = (e: MouseEvent): void => e.preventDefault();

/** Room (px) beside the table that reacts to the pointer: the handle of a line shows when the pointer is on its strip. */
const STRIP = 16;
/** The "+" bars: their thickness and the air between them and the table (px). */
const BAR = 12;
const GAP = 3;
/** Less of a line than this (px) in sight has no handle: it would sit on the edge of the scroller. */
const ENOUGH = 14;
/** Where the handle of a cell sits: this far (px) from the cell's end, at most this far below its top. */
const INSET = 7;
const FIRST_LINE = 22;

const box = (x: number, y: number, w: number, h: number): CSSProperties => ({
  left: 0,
  top: 0,
  width: w,
  height: h,
  transform: `translate(${x}px, ${y}px)`,
  transformOrigin: `${x + w / 2}px ${y + h / 2}px`, // `scale` is applied over `transform`
});

/** The room (px) the handle of a cell takes at the edge of it. */
export const CELL_HANDLE = 24;

/** The caret's cell: where it is, and whether its handle stands at its start because its words are at its end. */
export interface CaretCell {
  readonly box: GridBox;
  readonly atStart: boolean;
}

/** Props of {@link GripLayer}. */
export interface GripLayerProps {
  readonly editor: SatrainEditor;
  readonly grid: TableGrid;
  readonly table: HTMLTableElement | null;
  readonly place: CellPlace | null;
  readonly grips: boolean;
  readonly addHandles: boolean;
  readonly lineDrag: LineDrag | null;
  readonly edgeDrag: EdgeDrag | null;
  readonly openAxis: Axis | null;
  readonly openIndex: number;
  readonly openCount: number;
  /** The caret's cell has a handle of its own (its menu: color, alignment, merge, clear). */
  readonly cell: (CaretCell & { readonly open: boolean }) | null;
  readonly onCell: (handle: HTMLElement) => void;
  /** The handle of the cell is pressed: a drag from it picks cells. */
  readonly onCellDown: (e: React.PointerEvent<HTMLElement>) => void;
  /** Cells are being picked: the handle the finger came from is out of sight, but it stays under it. */
  readonly picking: boolean;
  /** What else stands over the table. */
  readonly children?: React.ReactNode;
  readonly onGripDown: (axis: Axis, index: number, e: React.PointerEvent<HTMLElement>) => void;
  readonly onGripKey: (axis: Axis, index: number, grip: HTMLElement) => void;
  readonly onEdgeDown: (axis: Axis, e: React.PointerEvent<HTMLElement>) => void;
  readonly onEdgeKey: (axis: Axis) => void;
}

/** The part of the table that is in sight. */
const seen = (grid: TableGrid): GridBox => ({
  left: Math.max(grid.left, grid.clip.left),
  right: Math.min(grid.right, grid.clip.right),
  top: Math.max(grid.top, grid.clip.top),
  bottom: Math.min(grid.bottom, grid.clip.bottom),
});

/** The part of a line that is in sight, `null` when it is too little for a handle. */
function shown(line: GridLine, from: number, to: number): GridLine | null {
  const start = Math.max(line.start, from);
  const size = Math.min(line.start + line.size, to) - start;
  return size >= Math.min(ENOUGH, line.size) ? { start, size } : null;
}

/** The drop line of a reorder in progress: before line `to` when moving up/before, after it when moving down/after. */
function dropLine(grid: TableGrid, view: GridBox, drag: LineDrag): CSSProperties {
  const lines: readonly GridLine[] = drag.axis === "row" ? grid.rows : grid.cols;
  const target = lines[drag.to];
  if (!target || drag.to === drag.from) return { display: "none" };
  const after = drag.to > drag.from;
  const visualEnd = drag.axis === "row" || !grid.rtl ? after : !after;
  const at = visualEnd ? target.start + target.size : target.start;
  return drag.axis === "row"
    ? box(view.left, at - 1.5, view.right - view.left, 3)
    : box(at - 1.5, view.top, 3, view.bottom - view.top);
}

/** The lines that were picked up, where they still stand: faded while it is on its way. */
function source(grid: TableGrid, view: GridBox, drag: LineDrag): CSSProperties {
  const { axis } = drag;
  const line = band(axis === "row" ? grid.rows : grid.cols, drag);
  const part =
    line &&
    shown(line, axis === "row" ? view.top : view.left, axis === "row" ? view.bottom : view.right);
  if (!part) return { display: "none" };
  return axis === "row"
    ? box(view.left, part.start, view.right - view.left, part.size)
    : box(part.start, view.top, part.size, view.bottom - view.top);
}

/** The lines a drag of a "+" bar would add (outside the table) or take away (its last ones). */
function preview(grid: TableGrid, view: GridBox, { axis, count }: EdgeDrag): CSSProperties {
  if (axis === "row") {
    const size = (grid.bottom - grid.top) / Math.max(1, grid.rows.length);
    const width = view.right - view.left;
    if (count > 0) return box(view.left, grid.bottom, width, size * count);
    const first = grid.rows[grid.rows.length + count]?.start ?? grid.bottom;
    return box(view.left, first, width, grid.bottom - first);
  }
  const size = (grid.right - grid.left) / Math.max(1, grid.cols.length);
  const height = view.bottom - view.top;
  if (count > 0)
    return box(grid.rtl ? grid.left - size * count : grid.right, view.top, size * count, height);
  const gone = grid.cols.slice(count).reduce((sum, line) => sum + line.size, 0);
  return box(grid.rtl ? grid.left : grid.right - gone, view.top, gone, height);
}

const onActivate = (run: (el: HTMLElement) => void) => (e: React.KeyboardEvent<HTMLElement>) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  e.preventDefault();
  run(e.currentTarget);
};

/**
 * The presentational layer of the table tools, in viewport coordinates: a handle on the row and the column the pointer is
 * on, the "+" bars at the end of each axis, the handle of the caret's cell, and what a gesture shows while it runs.
 * Everything is placed from the measured grid; it never reads layout itself.
 */
export function GripLayer(p: GripLayerProps): React.JSX.Element {
  const { grid, editor, place, lineDrag, edgeDrag } = p;
  const t = editor.t;
  const layer = useRef<HTMLDivElement>(null);
  // The handles are placed in the numbers of the viewport: the layer itself makes up for what the browser adds.
  useLayoutEffect(() => {
    const el = layer.current;
    if (!el?.parentElement) return;
    const { x, y } = fixedShift(el.parentElement);
    el.style.translate = `${x}px ${y}px`;
  });
  const view = seen(grid);
  const busy = lineDrag !== null || edgeDrag !== null;
  const lastRow = place !== null && place.row === grid.rows.length - 1;
  const lastColumn = place !== null && place.column === grid.cols.length - 1;
  const endInSight = grid.rtl ? grid.left >= grid.clip.left - 1 : grid.right <= grid.clip.right + 1;
  const bottomInSight = grid.bottom <= grid.clip.bottom + 1;
  // While the header row stays at the top of the page, its handles go with it and the rows pass under it.
  const { head } = grid;
  const headEnd = head ? head.start + head.size : view.top;
  const grip = (axis: Axis, own: GridLine, i: number): React.JSX.Element | null => {
    const line = axis === "row" && i === 0 && head ? head : own;
    const part =
      axis === "column"
        ? shown(line, view.left, view.right)
        : shown(line, line === head ? view.top : headEnd, view.bottom);
    if (!part) return null;
    const active = p.openAxis === axis && i >= p.openIndex && i < p.openIndex + p.openCount;
    const dragging =
      lineDrag?.axis === axis && i >= lineDrag.from && i < lineDrag.from + lineDrag.count;
    const near = !busy && (axis === "row" ? place?.row === i : place?.column === i);
    return (
      <button
        key={`${axis}${i}`}
        type="button"
        tabIndex={-1}
        className="satrain-table-grip"
        data-axis={axis}
        data-near={near ? "" : undefined}
        data-active={active ? "" : undefined}
        data-dragging={dragging ? "" : undefined}
        aria-label={t.t(axis === "row" ? "table.rowOptions" : "table.columnOptions", { n: i + 1 })}
        aria-haspopup="menu"
        style={
          axis === "row"
            ? box(grid.rtl ? view.right : view.left - STRIP, part.start, STRIP, part.size)
            : box(part.start, head ? head.start : view.top - STRIP, part.size, STRIP)
        }
        onMouseDown={keepFocus}
        onPointerDown={(e) => p.onGripDown(axis, i, e)}
        onKeyDown={onActivate((el) => p.onGripKey(axis, i, el))}
      >
        <span className="satrain-table-pill">
          <Icon name="grip" />
        </span>
      </button>
    );
  };
  const bar = (axis: Axis): React.JSX.Element => (
    <button
      type="button"
      tabIndex={-1}
      className="satrain-table-add"
      data-axis={axis}
      data-near={!busy && (axis === "row" ? lastRow : lastColumn) ? "" : undefined}
      data-dragging={edgeDrag?.axis === axis ? "" : undefined}
      aria-label={t.t(axis === "row" ? "table.addRowHandle" : "table.addColumnHandle")}
      style={
        axis === "row"
          ? box(view.left, grid.bottom + GAP, view.right - view.left, BAR)
          : box(
              grid.rtl ? grid.left - BAR - GAP : grid.right + GAP,
              view.top,
              BAR,
              view.bottom - view.top,
            )
      }
      onMouseDown={keepFocus}
      onPointerDown={(e) => p.onEdgeDown(axis, e)}
      onKeyDown={onActivate(() => p.onEdgeKey(axis))}
    >
      <Icon name="plus" />
    </button>
  );
  const cell = busy ? null : p.cell;
  // Inside the cell, clear of the border (which is for resizing), on its first line and beside its words. At the start of
  // a row it also stands clear of the row's own handle, which sits on the border there.
  const onLeft = cell !== null && grid.rtl !== cell.atStart;
  const cellEnd = cell ? (onLeft ? cell.box.left : cell.box.right) : 0;
  const first = cell?.atStart === true && (grid.rtl ? view.right : view.left) === cellEnd;
  const inset = first ? INSET + 8 : INSET;
  const cellMiddle = cell
    ? cell.box.top + Math.min((cell.box.bottom - cell.box.top) / 2, FIRST_LINE)
    : 0;
  const cellInSight =
    cell !== null &&
    cellEnd >= view.left - 1 &&
    cellEnd <= view.right + 1 &&
    cellMiddle > view.top &&
    cellMiddle < view.bottom;
  return (
    // The layer covers the viewport but must not catch the pointer (the portal host's `> *` rule sets `auto`): only the
    // handles inside it do.
    <div
      ref={layer}
      className="satrain-table-grips"
      dir={grid.rtl ? "rtl" : "ltr"}
      style={{ pointerEvents: "none" }}
      data-busy={busy ? "" : undefined}
      data-picking={p.picking ? "" : undefined}
    >
      {p.grips ? grid.rows.map((line, i) => grip("row", line, i)) : null}
      {p.grips ? grid.cols.map((line, i) => grip("column", line, i)) : null}
      {p.addHandles && endInSight ? bar("column") : null}
      {p.addHandles && bottomInSight ? bar("row") : null}
      {cellInSight ? (
        <button
          type="button"
          tabIndex={-1}
          className="satrain-table-cell"
          data-active={cell.open ? "" : undefined}
          aria-label={t.t("table.cellOptions")}
          aria-haspopup="menu"
          style={box(onLeft ? cellEnd + inset : cellEnd - inset - 14, cellMiddle - 11, 14, 22)}
          onMouseDown={keepFocus}
          onPointerDown={p.onCellDown}
          onClick={(e) => p.onCell(e.currentTarget)}
        >
          <Icon name="more" />
        </button>
      ) : null}
      {busy ? null : p.children}
      {lineDrag ? (
        <>
          <div className="satrain-table-source" style={source(grid, view, lineDrag)} />
          <LineGhost grid={grid} view={view} drag={lineDrag} table={p.table} />
          <div className="satrain-table-drop" style={dropLine(grid, view, lineDrag)} />
        </>
      ) : null}
      {edgeDrag && edgeDrag.count !== 0 ? (
        <div
          className="satrain-table-ghost"
          data-remove={edgeDrag.count < 0 ? "" : undefined}
          data-axis={edgeDrag.axis}
          style={preview(grid, view, edgeDrag)}
        >
          <span className="satrain-table-count" dir="ltr">
            {edgeDrag.count > 0 ? `+${edgeDrag.count}` : `−${-edgeDrag.count}`}
          </span>
        </div>
      ) : null}
    </div>
  );
}
