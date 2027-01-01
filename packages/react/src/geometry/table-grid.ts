import type { SatrainEditor } from "@satrain/core";
import type { Doc } from "./drop-gap.ts";
import { rectOf } from "./rect.ts";

/** One column or row of a table: where it starts and how big it is, in viewport px along its axis. */
export interface GridLine {
  readonly start: number;
  readonly size: number;
}

/** A box in viewport px. */
export interface GridBox {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** The measured grid of one table (viewport px). `cols` and `rows` are in LOGICAL order: column 0 is the inline start. */
export interface TableGrid extends GridBox {
  readonly rtl: boolean;
  readonly cols: readonly GridLine[];
  readonly rows: readonly GridLine[];
  /** Where the header row is seen while it stays at the top of the page, away from its own place in `rows`. */
  readonly head: GridLine | null;
  /** The part of the page the table can be seen in: its own sideways scroller and every scrolling panel around it. */
  readonly clip: GridBox;
}

/** Boundaries closer than this (px) are the same column edge. */
const SAME_EDGE = 1.5;

/** The table element a table node renders to (the node view wraps it in `.tableWrapper`). */
export function tableElement(editor: SatrainEditor, tablePos: number): HTMLTableElement | null {
  if (!editor.isMounted) return null;
  const dom = editor.tiptap.view.nodeDOM(tablePos);
  if (dom instanceof HTMLTableElement) return dom;
  const inner = dom instanceof Element ? dom.querySelector("table") : null;
  return inner instanceof HTMLTableElement ? inner : null;
}

/** Document position of the table that holds a DOM element (`null` outside tables). */
export function tablePosOf(editor: SatrainEditor, el: Element): number | null {
  const table = el.closest("table");
  if (!table || !editor.isMounted) return null;
  try {
    const view = editor.tiptap.view;
    if (!view.dom.contains(table)) return null;
    const $pos = view.state.doc.resolve(view.posAtDOM(table, 0));
    for (let d = $pos.depth; d >= 0; d--)
      if ($pos.node(d).type.spec["tableRole"] === "table") return d === 0 ? 0 : $pos.before(d);
  } catch {
    return null;
  }
  return null;
}

/** Where an element can be seen: the overlap of the window and every ancestor that cuts what is outside of it. */
export function visibleBox(el: Element): GridBox {
  const win = el.ownerDocument.defaultView;
  const box = { left: 0, top: 0, right: win?.innerWidth ?? 0, bottom: win?.innerHeight ?? 0 };
  for (
    let node = el.parentElement;
    node && node !== el.ownerDocument.body;
    node = node.parentElement
  ) {
    const { overflowX, overflowY } = getComputedStyle(node);
    if (overflowX === "visible" && overflowY === "visible") continue;
    const r = rectOf(node);
    if (overflowX !== "visible") {
      box.left = Math.max(box.left, r.left);
      box.right = Math.min(box.right, r.right);
    }
    if (overflowY !== "visible") {
      box.top = Math.max(box.top, r.top);
      box.bottom = Math.min(box.bottom, r.bottom);
    }
  }
  return box;
}

/**
 * Whether the words on the first line of a cell stand in the last `strip` px at its end while the same strip at its start
 * is free: numbers in an aligned column do. What is drawn in the cell belongs on the other side of them then.
 */
export function wordsAtEnd(cell: HTMLElement, rtl: boolean, strip: number): boolean {
  const range = cell.ownerDocument.createRange();
  range.selectNodeContents(cell);
  const box = rectOf(cell);
  const words = [...range.getClientRects()].filter(
    // What goes from edge to edge is the box of a paragraph, or a line that leaves no free side.
    (r) =>
      r.width > 0 &&
      r.top < box.top + strip * 2 &&
      (r.left - box.left >= strip || box.right - r.right >= strip),
  );
  if (words.length === 0) return false;
  const left = Math.min(...words.map((r) => r.left)) - box.left;
  const right = box.right - Math.max(...words.map((r) => r.right));
  return rtl ? left < strip && right >= strip : right < strip && left >= strip;
}

/** The column bands of a table, left to right. Stops reading as soon as every one of `columns` is known. */
function columnBands(table: HTMLTableElement, columns: number): GridLine[] {
  const bounds: number[] = [];
  const add = (edge: number): void => {
    let i = bounds.length;
    while (i > 0 && (bounds[i - 1] ?? 0) > edge) i--;
    const near = (at: number | undefined): boolean =>
      at !== undefined && Math.abs(at - edge) <= SAME_EDGE;
    if (!near(bounds[i - 1]) && !near(bounds[i])) bounds.splice(i, 0, edge);
  };
  for (const tr of table.rows) {
    for (const cell of tr.cells) {
      const c = rectOf(cell);
      add(c.left);
      add(c.right);
    }
    if (bounds.length > columns) break;
  }
  return bounds.slice(1).map((end, i) => {
    const start = bounds[i] ?? end;
    return { start, size: end - start };
  });
}

/**
 * Measure a table: row bands from its `<tr>`s and column bands from the cell edges (a merged cell only contributes edges
 * that other rows share). Read-only and called on demand: on scroll, resize and changes, once per frame at most.
 */
export function readTableGrid(editor: SatrainEditor, tablePos: number): TableGrid | null {
  const table = tableElement(editor, tablePos);
  if (!table) return null;
  const box = rectOf(table);
  const rtl = getComputedStyle(table).direction === "rtl";
  const rows: GridLine[] = [];
  for (const tr of table.rows) {
    const r = rectOf(tr);
    rows.push({ start: r.top, size: r.height });
  }
  const [first] = table.rows[0]?.cells ?? [];
  const seen = first ? rectOf(first) : null;
  const stuck = seen !== null && seen.top > (rows[0]?.start ?? seen.top) + 1;
  const visual = columnBands(table, table.querySelectorAll("colgroup > col").length || 1);
  return {
    left: box.left,
    right: box.right,
    top: box.top,
    bottom: box.bottom,
    rtl,
    cols: rtl ? visual.reverse() : visual,
    rows,
    head: stuck && seen.bottom <= box.bottom ? { start: seen.top, size: seen.height } : null,
    clip: visibleBox(table),
  };
}

/** The row at a height of the window: the header where it is seen, over the rows that pass under it. */
export const rowAt = (grid: TableGrid, y: number): number =>
  grid.head && y >= grid.head.start && y < grid.head.start + grid.head.size
    ? 0
    : lineAt(grid.rows, y);

/** The line at a coordinate, or the nearest one when it is outside of all of them (`-1` without lines). */
export function lineAt(lines: readonly GridLine[], at: number): number {
  let best = -1;
  let distance = Number.POSITIVE_INFINITY;
  lines.forEach((line, i) => {
    const d = Math.max(line.start - at, at - (line.start + line.size), 0);
    if (d < distance) {
      best = i;
      distance = d;
    }
  });
  return best;
}

/**
 * The table at `pos`, or `null`: what is drawn may be a moment behind a page that has just become shorter, and asking a
 * document for a place behind its end throws (EC-TBL-43).
 */
export function tableAt(editor: SatrainEditor, pos: number | null): Doc | null {
  if (pos === null || !editor.isMounted) return null;
  const { doc } = editor.tiptap.state;
  const node = pos < doc.content.size ? doc.nodeAt(pos) : null;
  return node?.type.spec["tableRole"] === "table" ? node : null;
}

/** The built-in UI switches of the table at `tablePos` (`table` feature options; everything on when unreadable). */
export function tableUiOf(
  editor: SatrainEditor,
  tablePos: number,
): { grips: boolean; reorder: boolean; addHandles: boolean; colors: boolean } {
  const spec = tableAt(editor, tablePos)?.type.spec["satrainTableUi"] as
    | Partial<{ grips: boolean; reorder: boolean; addHandles: boolean; colors: boolean }>
    | undefined; // as-ok: set by the table feature
  return {
    grips: spec?.grips ?? true,
    reorder: spec?.reorder ?? true,
    addHandles: spec?.addHandles ?? true,
    colors: spec?.colors ?? true,
  };
}
