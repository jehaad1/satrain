import type { SatrainEditor } from "@satrain/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { followMoves } from "../geometry/follow-moves.ts";
import { rectOf } from "../geometry/rect.ts";
import {
  type GridBox,
  lineAt,
  readTableGrid,
  rowAt,
  type TableGrid,
  tableAt,
  tablePosOf,
} from "../geometry/table-grid.ts";
import type { TableHover } from "./table-grips-lazy.tsx";

/** How long the tools stay after the pointer left the table: long enough to come back from a slip. */
const LEAVE_MS = 160;
/** How far around the table (px) the pointer still belongs to it: the room the handles and "+" bars take. */
const REACH = 26;

/** The row and the column the pointer is on (or nearest to, when it is on the handles beside the table). */
export interface CellPlace {
  readonly row: number;
  readonly column: number;
}

const sameLines = (a: readonly { start: number; size: number }[], b: typeof a): boolean =>
  a.length === b.length && a.every((l, i) => l.start === b[i]?.start && l.size === b[i]?.size);
const sameBox = (a: GridBox, b: GridBox): boolean =>
  a.left === b.left && a.right === b.right && a.top === b.top && a.bottom === b.bottom;

/** Same measured grid (so an idle re-measure does not re-render). */
function sameGrid(a: TableGrid | null, b: TableGrid | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    sameBox(a, b) &&
    sameBox(a.clip, b.clip) &&
    a.rtl === b.rtl &&
    sameLines(a.cols, b.cols) &&
    a.head?.start === b.head?.start &&
    sameLines(a.rows, b.rows)
  );
}

/** The moves of rows and columns that are still running in a table. */
const travelling = (table: Element): Animation[] =>
  (table.getAnimations?.({ subtree: true }) ?? []).filter(
    // Only ours: a style's own (the fade at the edge of a wide table) never ends.
    (a) =>
      a.playState === "running" && !(a instanceof CSSTransition) && !(a instanceof CSSAnimation),
  );

/** Whether a point is on the table or on the strip around it where its handles are. */
const within = (grid: TableGrid, x: number, y: number): boolean =>
  x >= Math.max(grid.left, grid.clip.left) - REACH &&
  x <= Math.min(grid.right, grid.clip.right) + REACH &&
  y >= Math.max(grid.top, grid.clip.top) - REACH &&
  y <= Math.min(grid.bottom, grid.clip.bottom) + REACH;

/**
 * The table the tools belong to: the one under the pointer or on whose edge strip it is, else `fallback` (the table that
 * holds the selection, for a finger or a selection of cells). Measures it, and again once per frame at most after a
 * scroll, a resize or a change. `place` is where the pointer is in it; from a press on until the pointer goes on, that is
 * the cell it pressed, also when a picture that arrives moves the page away under it.
 */
export function useActiveTable(
  editor: SatrainEditor,
  fallback: number | null,
  revision: number,
  initial: TableHover | null = null,
  caretCell: number | null = null,
): {
  readonly tablePos: number | null;
  readonly grid: TableGrid | null;
  readonly place: CellPlace | null;
  readonly hold: (held: boolean) => void;
  readonly remeasure: () => void;
} {
  const { rootRef } = useEditorContext();
  const [hovered, setHovered] = useState<number | null>(() =>
    initial ? tablePosOf(editor, initial.target) : null,
  );
  const [grid, setGrid] = useState<TableGrid | null>(null);
  const [place, setPlace] = useState<CellPlace | null>(null);
  const live = useRef<TableGrid | null>(null);
  const point = useRef<{ x: number; y: number } | null>(initial);
  /** The cell that was pressed, while the pointer rests there. When this came late, the press is seen by the caret. */
  const pressed = useRef<Element | null>(null);
  useState(() => {
    const cell = initial?.target.closest("td,th");
    const dom = caretCell === null ? null : editor.tiptap.view.nodeDOM(caretCell);
    if (cell && cell === dom) pressed.current = cell;
  });
  const held = useRef(false);
  const latest = useRef<() => void>(() => undefined);
  const tablePos = hovered ?? fallback;

  /** Read where the pointer is on the grid as it is now. */
  const locate = useCallback((): void => {
    const g = live.current;
    const cell = pressed.current?.isConnected ? rectOf(pressed.current) : null;
    const p = cell
      ? { x: cell.left + cell.width / 2, y: cell.top + cell.height / 2 }
      : point.current;
    const next =
      g && p && within(g, p.x, p.y) ? { row: rowAt(g, p.y), column: lineAt(g.cols, p.x) } : null;
    setPlace((cur) => (cur?.row === next?.row && cur?.column === next?.column ? cur : next));
  }, []);

  useEffect(() => {
    const doc = rootRef.current?.ownerDocument;
    if (!doc) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const clear = (): void => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };
    const leave = (): void => {
      timer ??= setTimeout(() => {
        timer = null;
        if (held.current) return;
        point.current = null;
        setHovered(null);
        setPlace(null);
      }, LEAVE_MS);
    };
    const move = (e: PointerEvent): void => {
      if (e.pointerType === "touch" || held.current) return;
      const from = point.current;
      if (pressed.current && from?.x === e.clientX && from.y === e.clientY) return; // the page moved, not the pointer
      pressed.current = null;
      const target = e.composedPath()[0];
      const pos = target instanceof Element ? tablePosOf(editor, target) : null;
      const onEdge = live.current !== null && within(live.current, e.clientX, e.clientY);
      if (pos === null && !onEdge) {
        leave();
        return;
      }
      clear();
      point.current = { x: e.clientX, y: e.clientY };
      if (pos !== null) setHovered(pos);
      locate();
    };
    const press = (e: PointerEvent): void => {
      const target = e.composedPath()[0];
      if (e.pointerType === "touch" || !(target instanceof Element)) return;
      pressed.current = tablePosOf(editor, target) === null ? null : target.closest("td,th");
    };
    const wheel = (): void => {
      pressed.current = null;
    };
    doc.addEventListener("pointerdown", press, true);
    doc.addEventListener("wheel", wheel, { passive: true });
    doc.addEventListener("pointermove", move);
    doc.documentElement.addEventListener("pointerleave", leave);
    return () => {
      clear();
      doc.removeEventListener("pointerdown", press, true);
      doc.removeEventListener("wheel", wheel);
      doc.removeEventListener("pointermove", move);
      doc.documentElement.removeEventListener("pointerleave", leave);
    };
  }, [editor, rootRef, locate]);

  // The hovered table can move in the document (someone typed above it) or go away.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a change of the document moves positions (revision)
  useEffect(() => {
    setHovered((cur) => {
      if (cur === null) return cur;
      const p = point.current;
      const root = rootRef.current?.getRootNode() as DocumentOrShadowRoot | undefined; // as-ok: a tree's root
      const under = pressed.current ?? (p ? root?.elementFromPoint(p.x, p.y) : null);
      const now = under ? tablePosOf(editor, under) : null;
      if (now !== null) return now;
      return tableAt(editor, cur) ? cur : null;
    });
  }, [editor, rootRef, revision]);

  const measure = useCallback((): void => {
    // Lines on their way to a new place (`settleLines`) are not where they will be: wait for them.
    const dom =
      tablePos === null || !editor.isMounted ? null : editor.tiptap.view.nodeDOM(tablePos);
    const moving = dom instanceof Element ? travelling(dom) : [];
    if (moving.length > 0 && live.current !== null) {
      void Promise.allSettled(moving.map((a) => a.finished)).then(() => latest.current());
      return;
    }
    const next = tablePos === null ? null : readTableGrid(editor, tablePos);
    live.current = next;
    setGrid((cur) => (sameGrid(cur, next) ? cur : next));
    locate();
  }, [editor, tablePos, locate]);
  latest.current = measure;
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure when the document changes (revision)
  useEffect(() => {
    measure();
    const root = rootRef.current;
    const win = root?.ownerDocument.defaultView ?? null;
    if (!root || !win || tablePos === null) return;
    let frame = 0;
    const again = (): void => {
      win.cancelAnimationFrame(frame);
      frame = win.requestAnimationFrame(measure);
    };
    win.addEventListener("scroll", again, true);
    win.addEventListener("resize", again);
    // Only this one tells of a phone's keyboard and of a zoomed page.
    const seen = win.visualViewport;
    seen?.addEventListener("scroll", again);
    seen?.addEventListener("resize", again);
    // A picture that loaded, a panel that opened, a column being resized: anything that changes the page's size.
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(again);
    sizes?.observe(root);
    const table = editor.isMounted ? editor.tiptap.view.nodeDOM(tablePos) : null;
    if (table instanceof Element) sizes?.observe(table);
    return () => {
      win.cancelAnimationFrame(frame);
      win.removeEventListener("scroll", again, true);
      win.removeEventListener("resize", again);
      seen?.removeEventListener("scroll", again);
      seen?.removeEventListener("resize", again);
      sizes?.disconnect();
    };
  }, [measure, rootRef, tablePos, revision]);

  useEffect(() => {
    const dom =
      tablePos === null || !editor.isMounted ? null : editor.tiptap.view.nodeDOM(tablePos);
    return dom instanceof Element ? followMoves(dom, () => latest.current()) : undefined;
  }, [editor, tablePos]);

  const hold = useCallback((v: boolean): void => {
    held.current = v;
  }, []);
  return { tablePos, grid, place, hold, remeasure: measure };
}
