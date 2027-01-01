import type { TableContext } from "@satrain/core";
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useEditorContext } from "../context/editor-context.tsx";
import { readCellRange } from "../geometry/cell-range.ts";
import { rectOf } from "../geometry/rect.ts";
import {
  type GridBox,
  type GridLine,
  type TableGrid,
  tableAt,
  tableElement,
  tableUiOf,
  wordsAtEnd,
} from "../geometry/table-grid.ts";
import { useCoarsePointer } from "../hooks/use-coarse-pointer.ts";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { useOverlayHost } from "../hooks/use-overlay-host.ts";
import { Menu } from "../ui/menu.tsx";
import { cellMenuEntries, runCellChoice } from "./cell-menu.ts";
import { type CaretCell, CELL_HANDLE, GripLayer } from "./grip-layer.tsx";
import { type Axis, addLines, lineMenuEntries, moveLine, runLineChoice } from "./line-menu.ts";
import { RangeKnobs } from "./range-knobs.tsx";
import { spareLines } from "./spare.ts";
import type { TableHover } from "./table-grips-lazy.tsx";
import { type CellPlace, useActiveTable } from "./use-active-table.ts";
import { useCellRange } from "./use-cell-range.ts";
import { useEdgeDrag } from "./use-edge-drag.ts";
import { useLineDrag } from "./use-line-drag.ts";
import { useTyping } from "./use-typing.ts";

interface OpenMenu {
  readonly tablePos: number;
  readonly axis: Axis;
  readonly index: number;
  /** How many lines from `index` on. */
  readonly count: number;
  readonly anchor: HTMLElement;
  readonly headerOn: boolean;
  readonly background: string | null;
}

/**
 * Table tools on the surface: a handle on the row and the column under the pointer (click = select the line and open its
 * menu, drag = reorder), "+" bars at the end of each axis (click = add one, drag = add many, drag back = remove the empty
 * ones) and a handle on the caret's cell. Everything funnels into the `table` feature's commands, so each gesture is one
 * undo step; the switches are the feature's options (`grips`, `reorder`, `addHandles`, `colors`).
 */
export function TableGrips({
  hover,
}: {
  /** Where the pointer is when this is first drawn (it moved while the code was on its way). */
  readonly hover?: RefObject<TableHover | null>;
}): React.JSX.Element | null {
  const { editor, dir, announce, ui: hostUI } = useEditorContext();
  // Nothing hovers where the main pointer is a finger: the tools follow the caret.
  const coarse = useCoarsePointer(window);
  const caret = useEditorState(editor, (e) => e.selection.table());
  const revision = useEditorState(editor, (e) => e.revision, Object.is);
  const editable = useEditorState(editor, (e) => e.isEditable, Object.is);
  const typing = useTyping(editor);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [cellMenu, setCellMenu] = useState<HTMLElement | null>(null);
  const focused = useEditorState(editor, (e) => e.isFocused, Object.is);
  // Put the keyboard away and they go with the caret; a menu of theirs has the focus itself.
  const follows = coarse && (focused || menu !== null || cellMenu !== null);
  const { tablePos, grid, place, hold, remeasure } = useActiveTable(
    editor,
    follows || caret?.cellSelection ? (caret?.tablePos ?? null) : null,
    revision,
    hover?.current ?? null,
    caret?.cellPos ?? null,
  );
  const host = useOverlayHost(true);
  const gridRef = useRef(grid);
  gridRef.current = grid;
  const posRef = useRef(tablePos);
  posRef.current = tablePos;

  const ui = useMemo(
    () => (tablePos === null || !editor.isMounted ? null : tableUiOf(editor, tablePos)),
    [editor, tablePos],
  );
  const t = editor.t;

  const picked = useCallback(
    (axis: Axis, index: number) => {
      const some = pickedLines(editor.selection.table(), posRef.current, axis);
      return some && index >= some.from && index < some.from + some.count
        ? some
        : { from: index, count: 1 };
    },
    [editor],
  );
  const openMenu = useCallback(
    (axis: Axis, pressed: number, anchor: HTMLElement, extend = false) => {
      const pos = posRef.current;
      if (pos === null) return;
      // With Shift the lines from the selected ones (or the caret's) to this one.
      const start = extend ? pickedLines(editor.selection.table(), pos, axis, true) : null;
      const { from: index, count } = start
        ? {
            from: Math.min(start.from, pressed),
            count: Math.max(start.from + start.count, pressed + 1) - Math.min(start.from, pressed),
          }
        : picked(axis, pressed);
      editor.commands.selectTableLine({ tablePos: pos, axis, index, count });
      if (extend) {
        editor.focus();
        return;
      }
      const ctx = editor.selection.table();
      setMenu({
        tablePos: pos,
        axis,
        index,
        count,
        anchor,
        headerOn: ctx ? (axis === "row" ? ctx.headerRow : ctx.headerColumn) : false,
        background: ctx?.background ?? null,
      });
    },
    [editor, picked],
  );
  const drop = useCallback(
    (axis: Axis, from: number, to: number, count: number) => {
      const pos = posRef.current;
      if (pos === null) return;
      if (!moveLine(editor, pos, axis, from, to, count)) return;
      announce(t.t(axis === "row" ? "table.movedRow" : "table.movedColumn", { n: to + 1 }));
      editor.focus();
    },
    [editor, announce, t],
  );
  const lines = useCallback(
    (axis: Axis) =>
      axis === "row" ? (gridRef.current?.rows ?? []) : (gridRef.current?.cols ?? []),
    [],
  );
  const table = useCallback(
    () => (posRef.current === null ? null : tableElement(editor, posRef.current)),
    [editor],
  );
  const { drag, start } = useLineDrag({
    enabled: ui?.reorder ?? false,
    onClick: openMenu,
    onDrop: drop,
    picked,
    lines,
    table,
  });

  const commit = useCallback(
    (axis: Axis, count: number) => {
      const pos = posRef.current;
      const g = gridRef.current;
      if (pos === null || !g) return;
      const at = axis === "row" ? g.rows.length : g.cols.length;
      if (count > 0) {
        const add = (): boolean =>
          editor.commands.insertTableLines({ tablePos: pos, axis, at, count, caret: true });
        if (addLines(editor, pos, axis, at, add, count))
          announce(t.t(axis === "row" ? "table.addedRows" : "table.addedColumns", { count }));
      } else if (editor.commands.trimTableLines({ tablePos: pos, axis, count: -count }))
        announce(
          t.t(axis === "row" ? "table.removedRows" : "table.removedColumns", { count: -count }),
        );
      else announce(t.t("table.trimBlocked"));
      editor.focus();
    },
    [editor, announce, t],
  );
  const unit = useCallback((axis: Axis) => {
    const g = gridRef.current;
    if (!g) return 24;
    return axis === "row"
      ? (g.bottom - g.top) / Math.max(1, g.rows.length)
      : (g.right - g.left) / Math.max(1, g.cols.length);
  }, []);
  const spare = useCallback(
    (axis: Axis) => spareLines(tableAt(editor, posRef.current), axis),
    [editor],
  );
  const edge = useEdgeDrag({ unit, spare, rtl: grid?.rtl ?? false, onCommit: commit });

  const { picking, start: pick } = useCellRange(editor, table);
  const busy = menu !== null || cellMenu !== null || drag !== null || edge.drag !== null || picking;
  useEffect(() => {
    hold(busy);
    if (!busy) remeasure();
  }, [busy, hold, remeasure]);

  const entries = useMemo(() => {
    if (!menu || !ui || !grid) return [];
    const state = {
      axis: menu.axis,
      index: menu.index,
      picked: menu.count,
      count: menu.axis === "row" ? grid.rows.length : grid.cols.length,
      headerOn: menu.headerOn,
      background: menu.background,
      colors: ui.colors,
      reorder: ui.reorder,
    };
    return lineMenuEntries(editor, state, hostUI?.colors);
  }, [editor, menu, ui, grid, hostUI]);

  /** The caret's cell, when it is in this table and nobody is writing in it. */
  const cell = useMemo((): CaretCell | null => {
    if (!grid || !caret || caret.cellSelection || caret.tablePos !== tablePos || typing)
      return null;
    const dom = editor.isMounted ? editor.tiptap.view.nodeDOM(caret.cellPos) : null;
    return dom instanceof HTMLElement
      ? { box: rectOf(dom), atStart: wordsAtEnd(dom, grid.rtl, CELL_HANDLE) }
      : null;
  }, [editor, grid, caret, tablePos, typing]);

  const held = useRef(cell);
  if (!picking) held.current = cell;
  /** Which cells are selected, for a finger, which has knobs to take more or fewer. */
  const chosen = useEditorState(editor, (e) => {
    const { selection } = e.tiptap.state;
    return coarse && "$headCell" in selection ? JSON.stringify(selection) : "";
  });
  const range = useMemo(() => {
    const el = chosen && grid ? table() : null;
    return el && grid ? readCellRange(el, grid.rtl) : null;
  }, [chosen, grid, table]);

  if (!host || !grid || !ui || !editable || tablePos === null) return null;
  if (!ui.grips && !ui.addHandles) return null;
  const rtl = (grid.rtl ? "rtl" : dir) === "rtl";
  const at = place ?? (coarse && caret ? caretPlace(grid, cell?.box ?? null) : null);
  const close = (reason: "escape" | "outside" | "detached"): void => {
    setMenu(null);
    setCellMenu(null);
    if (reason !== "outside") editor.focus();
  };
  return createPortal(
    <>
      <GripLayer
        editor={editor}
        grid={grid}
        table={drag ? table() : null}
        place={typing && !busy ? null : at}
        grips={ui.grips}
        addHandles={ui.addHandles}
        lineDrag={drag}
        edgeDrag={edge.drag}
        openAxis={menu?.axis ?? null}
        openIndex={menu?.index ?? -1}
        openCount={menu?.count ?? 0}
        cell={
          picking
            ? held.current && { ...held.current, open: false }
            : ui.grips && cell && inCell(at, grid, cell.box)
              ? { ...cell, open: cellMenu !== null }
              : null
        }
        onCell={setCellMenu}
        onCellDown={(e) => {
          const dom = caret ? editor.tiptap.view.nodeDOM(caret.cellPos) : null;
          if (dom instanceof HTMLElement) pick(dom, e);
        }}
        picking={picking}
        onGripDown={start}
        onGripKey={openMenu}
        onEdgeDown={edge.start}
        onEdgeKey={(axis) => commit(axis, 1)}
      >
        {range && !menu ? <RangeKnobs grid={grid} range={range} onDown={pick} /> : null}
      </GripLayer>
      {menu ? (
        <Menu
          open
          anchor={menu.anchor}
          items={entries}
          itemRole="menuitem"
          label={t.t(menu.axis === "row" ? "table.rowOptions" : "table.columnOptions", {
            n: menu.index + 1,
          })}
          placement={menu.axis === "row" ? (rtl ? "left-start" : "right-start") : "bottom-start"}
          offset={12}
          onDismiss={close}
          onSelect={(id) => {
            setMenu(null);
            runLineChoice(editor, menu.tablePos, menu.axis, menu.index, id, menu.count);
          }}
        />
      ) : null}
      {cellMenu && caret ? (
        <Menu
          open
          anchor={cellMenu}
          items={cellMenuEntries(editor, caret, hostUI?.colors)}
          itemRole="menuitem"
          label={t.t("table.cellOptions")}
          placement={rtl ? "left-start" : "right-start"}
          offset={6}
          onDismiss={close}
          onSelect={(id) => {
            setCellMenu(null);
            runCellChoice(editor, id);
          }}
        />
      ) : null}
    </>,
    host,
  );
}

/** The whole lines that are selected in the table at `tablePos`; `any`: or else the lines the selection touches. */
function pickedLines(
  sel: TableContext | null,
  tablePos: number | null,
  axis: Axis,
  any = false,
): { from: number; count: number } | null {
  if (!sel || sel.tablePos !== tablePos) return null;
  const count = axis === "row" ? sel.selectedRows : sel.selectedColumns;
  const from = axis === "row" ? sel.row : sel.column;
  return count > 0 || any ? { from, count: Math.max(1, count) } : null;
}

/** Is the pointer (or, by finger, the caret) in this cell? */
function inCell(at: CellPlace | null, grid: TableGrid, cell: GridBox): boolean {
  const row = at?.row === 0 && grid.head ? grid.head : at ? grid.rows[at.row] : undefined;
  const column = at ? grid.cols[at.column] : undefined;
  if (!row || !column) return false;
  const y = row.start + row.size / 2;
  const x = column.start + column.size / 2;
  return y > cell.top && y < cell.bottom && x > cell.left && x < cell.right;
}

/** The row and column of a cell box in the grid. */
function caretPlace(grid: TableGrid, cell: GridBox | null): CellPlace | null {
  if (!cell) return null;
  const find = (lines: readonly GridLine[], at: number): number =>
    lines.findIndex((l) => at >= l.start - 1 && at < l.start + l.size);
  return {
    row: find(grid.rows, cell.top + 1),
    column: find(grid.cols, (cell.left + cell.right) / 2),
  };
}
