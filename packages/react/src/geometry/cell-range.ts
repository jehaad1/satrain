import type { SatrainEditor } from "@satrain/core";
import { rootOf } from "./dom-root.ts";
import { rectOf } from "./rect.ts";
import { type GridBox, visibleBox } from "./table-grid.ts";

/** The cell of `table` at a point of the window, or the nearest one in sight when the point is outside of the table. */
export function cellAt(table: HTMLTableElement, x: number, y: number): HTMLElement | null {
  const box = rectOf(table);
  const clip = visibleBox(table);
  const within = (at: number, from: number, to: number): number =>
    Math.max(from + 2, Math.min(to - 2, at));
  const hits = rootOf(table).elementsFromPoint(
    within(x, Math.max(box.left, clip.left), Math.min(box.right, clip.right)),
    within(y, Math.max(box.top, clip.top), Math.min(box.bottom, clip.bottom)),
  );
  for (const hit of hits) {
    const cell = hit.closest<HTMLElement>("td, th");
    if (cell && table.contains(cell)) return cell;
  }
  return null;
}

/** Document position of a cell element, `null` when it is no longer on the page. */
export function cellPosOf(editor: SatrainEditor, cell: HTMLElement): number | null {
  if (!editor.isMounted || !editor.tiptap.view.dom.contains(cell)) return null;
  return editor.tiptap.view.posAtDOM(cell, 0) - 1;
}

/** The selected cells of a table: the box around them, and the cells in its first and its last corner. */
export interface CellRange extends GridBox {
  readonly first: HTMLElement;
  readonly last: HTMLElement;
}

/** Measure the selected cells of `table`; `null` when none are. */
export function readCellRange(table: HTMLTableElement, rtl: boolean): CellRange | null {
  const cells = [...table.querySelectorAll<HTMLElement>(".selectedCell")].map((el) => ({
    el,
    box: rectOf(el),
  }));
  if (cells.length === 0) return null;
  const box = {
    left: Math.min(...cells.map((c) => c.box.left)),
    right: Math.max(...cells.map((c) => c.box.right)),
    top: Math.min(...cells.map((c) => c.box.top)),
    bottom: Math.max(...cells.map((c) => c.box.bottom)),
  };
  /** The cell that reaches into a corner: with merged cells it is not always the first or the last one written. */
  const corner = (left: boolean, top: boolean): HTMLElement | undefined =>
    cells.find(
      (c) =>
        Math.abs(left ? c.box.left - box.left : c.box.right - box.right) < 2 &&
        Math.abs(top ? c.box.top - box.top : c.box.bottom - box.bottom) < 2,
    )?.el;
  const first = corner(!rtl, true) ?? cells[0]?.el;
  const last = corner(rtl, false) ?? cells[cells.length - 1]?.el;
  return first && last ? { ...box, first, last } : null;
}
