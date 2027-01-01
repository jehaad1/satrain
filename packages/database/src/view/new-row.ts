import type { CellValue, Field, FilterCondition, View } from "../model.ts";
import { isWritable } from "./paste.ts";

/** The value that makes a new row pass one condition, when there is only one reasonable one. */
function valueFor(field: Field, c: FilterCondition): CellValue | undefined {
  const { op, value } = c;
  if (op === "checked") return true;
  if (value === null || value === undefined || value === "") return undefined;
  const list = Array.isArray(value) ? (value as readonly string[]) : null; // as-ok: option or row ids
  if (field.type === "multiSelect" || field.type === "relation") {
    if (op !== "hasAny" && op !== "hasAll" && op !== "is" && op !== "contains") return undefined;
    const ids = list ?? [String(value)];
    return ids.length === 0 ? undefined : op === "hasAny" ? ids.slice(0, 1) : ids;
  }
  if (field.type === "select")
    return op === "is" ? String(value) : op === "hasAny" ? list?.[0] : undefined;
  if (
    op === "is" ||
    op === "eq" ||
    op === "onOrAfter" ||
    op === "onOrBefore" ||
    op === "gte" ||
    op === "lte"
  )
    return typeof value === "string" || typeof value === "number" ? value : undefined;
  return undefined;
}

/**
 * What a row made in this view starts with, so that it does not vanish behind the view's own filter: "Status is Done"
 * gives a new row that status. Only conditions that must all hold count.
 *
 * @example
 * startValues(view, fields) // { status: "done" }
 */
export function startValues(
  view: View,
  fields: readonly Field[],
): Readonly<Record<string, CellValue>> {
  const values: Record<string, CellValue> = {};
  const items = view.filter?.items ?? [];
  if (view.filter?.mode === "or" && items.length > 1) return values;
  for (const item of items) {
    if (item.kind !== "condition") continue;
    const field = fields.find((f) => f.id === item.field);
    const value = field && isWritable(field) ? valueFor(field, item) : undefined;
    if (value !== undefined) values[item.field] = value;
  }
  return values;
}
