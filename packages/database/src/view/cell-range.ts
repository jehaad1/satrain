import type { CellValue, Field, Row } from "../model.ts";
import type { CellPos } from "./grid-nav.ts";
import { isWritable } from "./paste.ts";

/** A block of cells (indexes into the data rows and the visible fields, both ends included). */
export interface CellRange {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

/** The block between two corners. */
export const rangeOf = (a: CellPos, b: CellPos): CellRange => ({
  top: Math.min(a.row, b.row),
  bottom: Math.max(a.row, b.row),
  left: Math.min(a.col, b.col),
  right: Math.max(a.col, b.col),
});

/** How many cells a block has. */
export const cellsIn = (r: CellRange): number => (r.bottom - r.top + 1) * (r.right - r.left + 1);

/** Are the rows of a block still together, `by` lines further down? */
export function carriedBy(
  before: readonly Row[],
  after: readonly Row[],
  range: CellRange,
  by: number,
): boolean {
  for (let i = range.top; i <= range.bottom; i++) {
    const id = before[i]?.id;
    if (id !== undefined && after[i + by]?.id !== id) return false;
  }
  return true;
}

/** Changes to rows, one per row that changes. */
export type RowPatches = readonly {
  readonly row: Row;
  readonly patch: Readonly<Record<string, CellValue>>;
}[];

/** Empty every cell of a block that can be written and is not empty already. */
export function clearPatches(
  rows: readonly Row[],
  fields: readonly Field[],
  range: CellRange,
): RowPatches {
  const targets = fields.slice(range.left, range.right + 1).filter(isWritable);
  return rows.slice(range.top, range.bottom + 1).flatMap((row) => {
    const full = targets.filter((f) => row.values[f.id] !== undefined && row.values[f.id] !== null);
    return full.length === 0
      ? []
      : [{ row, patch: Object.fromEntries(full.map((f) => [f.id, null])) }];
  });
}

/** Fill a block down from its first row; one row alone takes the values of the row above it. */
export function fillDownPatches(
  rows: readonly Row[],
  fields: readonly Field[],
  range: CellRange,
): RowPatches {
  const from = range.top === range.bottom ? range.top - 1 : range.top;
  const source = rows[from];
  if (!source) return [];
  const targets = fields.slice(range.left, range.right + 1).filter(isWritable);
  return rows.slice(from + 1, range.bottom + 1).map((row) => ({
    row,
    patch: Object.fromEntries(targets.map((f) => [f.id, source.values[f.id] ?? null])),
  }));
}

/**
 * What a paste writes over a selected block: one cell, or lines that go into it a whole number of times, repeat until
 * the block is full (like a spreadsheet); anything else is pasted once from its first cell.
 */
export function tileOver<T>(
  matrix: readonly (readonly T[])[],
  range: CellRange,
  empty: T,
): readonly (readonly T[])[] {
  const [h, w] = [range.bottom - range.top + 1, range.right - range.left + 1];
  const mh = matrix.length;
  const mw = Math.max(0, ...matrix.map((l) => l.length));
  if (mh === 0 || mw === 0 || h % mh !== 0 || w % mw !== 0 || (h === mh && w === mw)) return matrix;
  return Array.from({ length: h }, (_, i) =>
    Array.from({ length: w }, (_, k) => matrix[i % mh]?.[k % mw] ?? empty),
  );
}
