import type { SatrainEditor } from "@satrain/core";
import { activeElementOf } from "./dom-root.ts";
import { fixedShift } from "./fixed-shift.ts";
import { rectOf } from "./rect.ts";
import { tablePosOf, visibleBox } from "./table-grid.ts";

// module-state-ok: immutable interaction constants (grab zone either side of a column border, key steps in px)
const GRAB = 5;
const STEP = 8;
const STEP_BIG = 32;
const MIN = 40;
const MAX = 2000;
/** This close (px) to the edge of the window a drag goes on by itself. */
const EDGE = 16;

/** A table cell element and the direction it lays out in. */
interface Target {
  readonly cell: HTMLTableCellElement;
  readonly rtl: boolean;
}

const isCell = (el: Element | null): el is HTMLTableCellElement =>
  el instanceof HTMLTableCellElement;

/**
 * The cell whose inline-END border is under the pointer. `prosemirror-tables`' own resize plugin hit-tests the
 * physical right edge, which is why it does nothing in RTL: here "end" is resolved per cell from its computed
 * direction, and a pointer just inside the NEXT cell's start edge counts as the previous cell's end edge.
 */
function borderAt(view: HTMLElement, e: MouseEvent): Target | null {
  const [hit] = e.composedPath(); // not `e.target`: inside a shadow root that is the host
  const target = hit instanceof Element ? hit.closest("td,th") : null;
  if (!isCell(target) || !view.contains(target)) return null;
  const rtl = getComputedStyle(target).direction === "rtl";
  const r = rectOf(target);
  const fromEnd = rtl ? e.clientX - r.left : r.right - e.clientX;
  const fromStart = rtl ? r.right - e.clientX : e.clientX - r.left;
  if (fromEnd <= GRAB) return { cell: target, rtl };
  const previous = target.previousElementSibling;
  if (fromStart <= GRAB && isCell(previous)) return { cell: previous, rtl };
  return null;
}

/** Index of the column (`<col>`) a cell ends on, from the cells before it (rowspan from rows above is ignored). */
function columnIndex(cell: HTMLTableCellElement): number {
  let index = -1;
  for (let c: Element | null = cell; c; c = c.previousElementSibling)
    if (isCell(c)) index += c.colSpan;
  return index;
}

/** How wide every column of a table is now, in logical order. */
function columnWidths(table: HTMLTableElement): number[] | null {
  const cols = [...table.querySelectorAll("colgroup > col")];
  const widths = new Array<number>(cols.length).fill(0);
  for (const row of table.rows) {
    for (const cell of row.cells) {
      if (cell.colSpan === 1) widths[columnIndex(cell)] ||= rectOf(cell).width;
    }
    if (row.cells.length === cols.length && widths.every(Boolean)) return widths;
  }
  // Every column is under a merged cell somewhere: only the sum is known, so each gets an equal part.
  return widths.map((w) => w || rectOf(table).width / Math.max(1, cols.length));
}

interface Preview {
  set(width: number): void;
  restore(): void;
}

/**
 * Live feedback while dragging. The other columns are held at the width they have, so only the one being dragged
 * changes, and the table grows or shrinks at its end. Written straight onto the `<col>`s: one transaction is committed
 * when the drag is over.
 */
function previewFor(table: HTMLTableElement, widths: readonly number[], index: number): Preview {
  const cols = [...table.querySelectorAll<HTMLElement>("colgroup > col")];
  const saved = [table, ...cols].map((el) => el.style.cssText);
  return {
    set(width) {
      let total = 0;
      cols.forEach((col, i) => {
        const now = i === index ? width : (widths[i] ?? 0);
        total += now;
        col.style.minWidth = "";
        col.style.width = `${now}px`;
      });
      table.style.minWidth = "";
      table.style.width = `${total}px`;
    },
    restore() {
      [table, ...cols].forEach((el, i) => {
        el.style.cssText = saved[i] ?? "";
      });
    },
  };
}

/** The last column of a wide table grows past the edge of its scroller: bring its border back into sight. */
function keepInSight(wrapper: HTMLElement, { cell, rtl }: Target): void {
  if (wrapper.scrollWidth <= wrapper.clientWidth) return;
  const box = rectOf(wrapper);
  const at = rtl ? rectOf(cell).left : rectOf(cell).right;
  if (at > box.right - 2) wrapper.scrollLeft += at - box.right + 2;
  else if (at < box.left + 2) wrapper.scrollLeft -= box.left + 2 - at;
}

/** The width at which nothing in a column has to wrap (up to a comfortable line). */
function fittingWidth(table: HTMLTableElement, index: number): number {
  const copy = table.cloneNode(true) as HTMLTableElement; // as-ok: a clone has the type of its original
  copy.querySelector("colgroup")?.remove();
  copy.style.cssText =
    "position:absolute;visibility:hidden;inset-inline-start:0;top:0;table-layout:auto;width:max-content;min-width:0";
  copy.setAttribute("aria-hidden", "true");
  copy.inert = true;
  // Beside the editor, not in it: the editor watches its own content.
  const host = table.closest(".satrain-prose")?.parentElement ?? table.ownerDocument.body;
  const shell = host.appendChild(table.ownerDocument.createElement("div"));
  shell.className = "satrain-prose";
  shell.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
  shell.append(copy);
  let width = 0;
  for (const row of copy.rows)
    for (const cell of row.cells)
      if (cell.colSpan === 1 && columnIndex(cell) === index)
        width = Math.max(width, rectOf(cell).width);
  shell.remove();
  return Math.ceil(Math.min(480, width || rectOf(table).width));
}

/** The line that shows which border is about to move, and where it is while it moves. */
function guideFor(hostOf: () => HTMLElement | null): {
  show(cell: HTMLTableCellElement, rtl: boolean): void;
  /** Is the border still where the line was drawn? */
  holds(): boolean;
  hide(): void;
} {
  let line: HTMLElement | null = null;
  let drawn: { cell: HTMLTableCellElement; x: number; y: number } | null = null;
  return {
    show(cell, rtl) {
      const table = cell.closest("table");
      const host = line?.parentElement ?? hostOf();
      if (!host || !table) return;
      line ??= host.appendChild(host.ownerDocument.createElement("div"));
      line.className = "satrain-table-guide";
      line.style.pointerEvents = "none"; // over the host's own rule: the border under it is what is being aimed at
      const c = rectOf(cell);
      drawn = { cell, x: c.left, y: c.top };
      const t = rectOf(table);
      const clip = visibleBox(table);
      const top = Math.max(t.top, clip.top);
      const x = rtl ? c.left : c.right;
      line.hidden = x < clip.left - 1 || x > clip.right + 1;
      const shift = fixedShift(host);
      line.style.transform = `translate(${x - 1.5 + shift.x}px, ${top + shift.y}px)`;
      line.style.height = `${Math.max(0, Math.min(t.bottom, clip.bottom) - top)}px`;
    },
    holds() {
      const now = drawn && rectOf(drawn.cell);
      return !!now && now.left === drawn?.x && now.top === drawn.y;
    },
    hide() {
      line?.remove();
      line = null;
      drawn = null;
    },
  };
}

/**
 * Direction-aware column resizing for tables (EC-TBL-01/02/20): drag a column border, double-click it to fit what the
 * column holds, or `Alt+←/→` (8 px, `Shift` 32 px) on the column at the caret. A gesture changes one column: the others
 * keep the width they have on screen. Commits ONE transaction per gesture. `host` tells where the guide line is drawn; it
 * is asked for when the first line is.
 * Returns a disposer.
 */
export function attachTableResize(
  editor: SatrainEditor,
  doc: Document = document,
  host: () => HTMLElement | null = () => null,
): () => void {
  const win = doc.defaultView ?? window;
  const guide = guideFor(host);
  let drag: { stop(cancel: boolean): void } | null = null;

  const surface = (): HTMLElement | null => (editor.isMounted ? editor.tiptap.view.dom : null);

  /** Give one column a width; the others keep theirs. */
  const commit = (cell: HTMLTableCellElement, width: number, widths: readonly number[]): void => {
    const table = cell.closest("table");
    const pos = table ? tablePosOf(editor, table) : null;
    if (pos === null) return;
    const index = columnIndex(cell);
    editor.commands.setColumnWidths({
      tablePos: pos,
      widths: widths.map((w, i) => (i === index ? width : w)),
    });
  };

  const leave = (view: HTMLElement): void => {
    if (!view.hasAttribute("data-col-resize")) return;
    view.removeAttribute("data-col-resize");
    guide.hide();
  };
  const onHover = (e: PointerEvent): void => {
    const view = surface();
    if (!view || drag) return;
    const hit =
      e.pointerType === "touch" || e.buttons !== 0 || !editor.isEditable ? null : borderAt(view, e);
    if (!hit) {
      leave(view);
      return;
    }
    view.setAttribute("data-col-resize", "");
    guide.show(hit.cell, hit.rtl);
  };

  const onDown = (e: PointerEvent): void => {
    const view = surface();
    if (!view || e.button !== 0 || e.pointerType === "touch" || !editor.isEditable) return;
    const hit = borderAt(view, e);
    const table = hit?.cell.closest("table");
    const widths = table ? columnWidths(table) : null;
    if (!hit || !table || !widths) return;
    e.preventDefault(); // no text selection while dragging, and the caret stays where it was
    e.stopPropagation();
    const index = columnIndex(hit.cell);
    const wrapper = table.parentElement;
    const startX = e.clientX;
    const startWidth = widths[index] ?? rectOf(hit.cell).width;
    const sign = hit.rtl ? -1 : 1;
    const preview = previewFor(table, widths, index);
    let width = startWidth;
    let moved = false;
    let x = startX;
    let frame = 0;
    let extra = 0;
    view.setAttribute("data-col-resizing", "");
    guide.show(hit.cell, hit.rtl);

    const draw = (): void => {
      frame = 0;
      // At the edge of the window the pointer cannot go on: the column does, slowly, for as long as it is held there.
      const past = Math.max(0, x - win.innerWidth + EDGE) - Math.max(0, EDGE - x);
      extra += Math.sign(past) * Math.min(6, Math.abs(past) / 4);
      width = Math.max(MIN, Math.min(MAX, Math.round(startWidth + sign * (x - startX + extra))));
      preview.set(width);
      if (wrapper) keepInSight(wrapper, hit);
      guide.show(hit.cell, hit.rtl);
      if (past !== 0 && width > MIN && width < MAX) frame = win.requestAnimationFrame(draw);
    };
    const onMove = (m: PointerEvent): void => {
      if (m.buttons === 0) {
        finish(false); // released outside of the window
        return;
      }
      x = m.clientX;
      if (!moved && Math.abs(x - startX) < 2) return;
      moved = true;
      if (!frame) frame = win.requestAnimationFrame(draw);
    };
    const finish = (cancel: boolean): void => {
      if (frame) win.cancelAnimationFrame(frame);
      if (frame && !cancel) draw();
      win.cancelAnimationFrame(frame);
      win.removeEventListener("pointermove", onMove, true);
      win.removeEventListener("pointerup", onUp, true);
      win.removeEventListener("pointercancel", onCancel, true);
      win.removeEventListener("blur", onCancel, true);
      win.removeEventListener("keydown", onKey, true);
      view.removeAttribute("data-col-resizing");
      drag = null;
      if (moved && !cancel && width !== Math.round(startWidth)) {
        preview.restore();
        commit(hit.cell, width, widths);
      } else if (moved) preview.restore();
      leave(view);
      editor.focus(); // the pointerdown was default-prevented: keep Ctrl+Z working
    };
    const onUp = (): void => finish(false);
    const onCancel = (): void => finish(true);
    const onKey = (k: KeyboardEvent): void => {
      if (k.key !== "Escape") return;
      k.preventDefault();
      k.stopPropagation();
      finish(true);
    };
    win.addEventListener("pointermove", onMove, true);
    win.addEventListener("pointerup", onUp, true);
    win.addEventListener("pointercancel", onCancel, true);
    win.addEventListener("blur", onCancel, true);
    win.addEventListener("keydown", onKey, true);
    drag = { stop: finish };
  };

  const onDouble = (e: MouseEvent): void => {
    const view = surface();
    const hit = view && editor.isEditable ? borderAt(view, e) : null;
    const table = hit?.cell.closest("table");
    const widths = table ? columnWidths(table) : null;
    if (!hit || !table || !widths) return;
    e.preventDefault();
    e.stopPropagation();
    commit(hit.cell, Math.max(MIN, fittingWidth(table, columnIndex(hit.cell))), widths);
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    const view = surface();
    if (!view || !e.altKey || e.ctrlKey || e.metaKey || !editor.isEditable) return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    if (!view.contains(activeElementOf(view))) return;
    const ctx = editor.selection.table();
    if (!ctx) return;
    const dom = editor.tiptap.view.nodeDOM(ctx.cellPos);
    const table = dom instanceof HTMLTableCellElement ? dom.closest("table") : null;
    const widths = table ? columnWidths(table) : null;
    if (!(dom instanceof HTMLTableCellElement) || !widths) return;
    const widen = e.key === "ArrowRight"; // a size is a value: the same key in both directions of writing
    const step = e.shiftKey ? STEP_BIG : STEP;
    const now = widths[columnIndex(dom)] ?? rectOf(dom).width;
    e.preventDefault();
    e.stopPropagation();
    commit(dom, Math.max(MIN, Math.round(now + (widen ? step : -step))), widths);
  };
  /**
   * The page moves under a resting pointer: the line would stay behind. Something else may have scrolled, or the event
   * may tell of a scroll from before the line was drawn: then it stays.
   */
  const onScroll = (): void => {
    const view = surface();
    if (view && !drag && !guide.holds()) leave(view);
  };

  doc.addEventListener("pointermove", onHover, true);
  doc.addEventListener("pointerdown", onDown, true);
  doc.addEventListener("dblclick", onDouble, true);
  doc.addEventListener("keydown", onKeyDown, true);
  win.addEventListener("scroll", onScroll, true);
  return () => {
    doc.removeEventListener("pointermove", onHover, true);
    doc.removeEventListener("pointerdown", onDown, true);
    doc.removeEventListener("dblclick", onDouble, true);
    doc.removeEventListener("keydown", onKeyDown, true);
    win.removeEventListener("scroll", onScroll, true);
    drag?.stop(true);
    guide.hide();
  };
}
