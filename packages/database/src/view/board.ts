import type { RowPosition } from "../adapter.ts";
import type { CellValue, Field, Row, RowId } from "../model.ts";
import type { RowGroup } from "../query.ts";
import { cellOf, isFormulaError, type ValueContext } from "../values.ts";
import { shiftDateCell } from "./calendar-math.ts";

/** What moving a card does. */
export interface BoardMovePlan {
  /** New value of the group field (omitted when the card stays in its column). */
  readonly patch: Readonly<Record<string, CellValue>> | null;
  /** New position among the rows (omitted when the sort is not manual or nothing moves). */
  readonly at: RowPosition | null;
  /** Nothing would change. */
  readonly noop: boolean;
}

/**
 * What a cell holds after its card came into the column `to`: the value of the column, with what else the cell held (the
 * other choices and people, the time of a day). A new card has no `current`.
 */
export function columnValue(
  field: Field,
  to: string | null,
  current: CellValue = null,
  from: string | null = null,
): CellValue {
  if (field.type === "checkbox") return to === "true";
  if (field.type === "relation" && field.multiple === false) return to === null ? null : [to];
  if (field.type === "multiSelect" || field.type === "relation" || field.type === "person") {
    const held = Array.isArray(current) ? current.map(String) : current ? [String(current)] : [];
    const ids = held.filter((id) => id !== from);
    if (to !== null && !ids.includes(to)) ids.push(to);
    return ids.length > 0 ? ids : null;
  }
  if (to === null) return null;
  if (field.type === "number" || field.type === "rating") return Number(to);
  if (field.type === "date" && from !== null)
    return shiftDateCell(current, Math.round((Date.parse(to) - Date.parse(from)) / 864e5));
  return to;
}

/**
 * Plan dropping `row` into column `to` at `index` (0 = first). Moving between columns rewrites the group field
 * (single select: the new option; several choices or people: the one of the source column makes place for the new one; a
 * date: the same time on the new day; empty column: clears);
 * the card is placed before the card now at `index`, or after the last one. With a sort active the manual order is
 * not shown, so `at` is `null` (the card lands by its sort key).
 *
 * @example
 * planBoardMove({ row, field, from: "todo", to: "done", index: 0, columns, manual: true, ctx })
 * @since 0.1.0
 */
export function planBoardMove(input: {
  readonly row: Row;
  readonly field: Field;
  readonly from: string | null;
  readonly to: string | null;
  readonly index: number;
  readonly columns: readonly RowGroup[];
  readonly manual: boolean;
  readonly ctx: ValueContext;
}): BoardMovePlan {
  const { row, field, from, to, index, columns, manual, ctx } = input;
  const target = columns.find((c) => c.key === to)?.rows.filter((r) => r.id !== row.id) ?? [];
  const sameColumn = from === to;
  let patch: Record<string, CellValue> | null = null;
  if (!sameColumn) {
    const current = cellOf(row, field, ctx);
    patch = { [field.id]: columnValue(field, to, isFormulaError(current) ? null : current, from) };
  }
  let at: RowPosition | null = null;
  if (manual) {
    const here = columns.find((c) => c.key === from)?.rows.findIndex((r) => r.id === row.id) ?? -1;
    // `index` counts the other cards, so only the card's own number leaves it where it is.
    if (!(sameColumn && here === index)) {
      const before = target[Math.min(index, target.length)];
      const after = target[target.length - 1];
      at =
        index < target.length && before
          ? { before: before.id }
          : after
            ? { after: after.id }
            : null;
    }
  }
  return { patch, at, noop: patch === null && at === null };
}

/** Column index to move to for the keyboard (`Alt+Arrow`): `-1` / `+1` in *reading* direction, clamped. */
export function neighbourColumn(
  columns: readonly RowGroup[],
  from: string | null,
  step: -1 | 1,
): string | null | undefined {
  const at = columns.findIndex((c) => c.key === from);
  const next = columns[at + step];
  return next === undefined ? undefined : next.key;
}

/** Position of a row inside its column (for keyboard reordering with Alt+Up/Down). */
export function reorderWithin(rows: readonly Row[], id: RowId, step: -1 | 1): RowPosition | null {
  const i = rows.findIndex((r) => r.id === id);
  const other = rows[i + step];
  if (i < 0 || !other) return null;
  return step < 0 ? { before: other.id } : { after: other.id };
}
