import type { CellValue, Field, Row } from "../../model.ts";
import { type CellPos, type GridDims, tabCell } from "../../view/grid-nav.ts";
import { isWritable } from "../../view/paste.ts";
import { saveInView } from "../../view/saves.ts";
import { type CommitMove, isTyped } from "../cell-editor.tsx";
import type { DatabaseUI } from "../context.tsx";
import type { CurrentCell } from "./use-current-cell.ts";

/** Options of {@link useCellWriting}. */
export interface CellWritingOptions {
  readonly ui: DatabaseUI;
  readonly fields: readonly Field[];
  readonly rows: readonly Row[];
  readonly dims: GridDims;
  readonly editable: boolean;
  /** The main pointer is a finger. */
  readonly coarse: boolean;
  readonly cell: CurrentCell;
  /** Make a cell the current one, bring it into sight and give it the keys. */
  readonly go: (to: CellPos) => void;
}

/** What writing in a cell does, and where it goes on from there. */
export function useCellWriting(o: CellWritingOptions): {
  readonly writable: (col: number) => boolean;
  readonly start: (at: CellPos, seed?: string) => void;
  readonly commit: (row: Row, col: number, value: CellValue | undefined, move: CommitMove) => void;
  readonly toggle: (row: Row, col: number) => void;
  readonly rate: (row: Row, col: number, stars: number) => void;
} {
  const { fields, rows, dims, cell, go } = o;
  const { history } = o.ui;
  const writable = (col: number): boolean => {
    const f = fields[col];
    return f !== undefined && o.editable && isWritable(f);
  };
  const toggle = (row: Row, col: number): void => {
    const f = fields[col];
    if (f && writable(col))
      saveInView(history.updateRow(row, { [f.id]: row.values[f.id] !== true }));
  };
  const start = (at: CellPos, seed?: string): void => {
    const f = fields[at.col];
    const row = rows[at.row];
    if (!f || !row || !writable(at.col)) return;
    if (f.type === "checkbox") toggle(row, at.col);
    else if (f.type !== "rating") cell.edit(at, seed);
  };
  const next = (move: CommitMove): CellPos | null => {
    const { active } = cell;
    if (move === "stay") return null;
    if (move !== "down") return tabCell(active, dims, move === "left") ?? active;
    return { row: Math.min(dims.rows - 1, active.row + 1), col: active.col };
  };
  const commit = (row: Row, col: number, value: CellValue | undefined, move: CommitMove): void => {
    const field = fields[col];
    const to = next(move);
    cell.stop();
    // The next cell is chosen, and has the keys, before the value is saved: a store takes its time, a person does not
    // wait for it, and the new value may sort the row away.
    if (to) go(to);
    else cell.focus();
    // On a phone the keyboard stays only as long as there is a field to write in.
    const on = o.coarse && move === "down" && to?.row !== cell.active.row;
    if (to && on && field && isTyped(field)) start(to);
    if (field && value !== undefined) saveInView(history.updateRow(row, { [field.id]: value }));
  };
  return {
    writable,
    start,
    commit,
    toggle,
    rate: (row, col, stars) => {
      const f = fields[col];
      if (f?.type === "rating")
        saveInView(history.updateRow(row, { [f.id]: Math.min(f.max ?? 5, stars) || null }));
    },
  };
}
