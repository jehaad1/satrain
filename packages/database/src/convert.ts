import type { CellValue, Field, Row } from "./model.ts";
import { optionFor, readCell } from "./read-cell.ts";
import { cellText, computedType, isEmpty, toTime, type ValueContext } from "./values.ts";

/**
 * Convert one stored value to another field type (best effort, never throws). `null` means "cannot convert" and the
 * caller decides between clearing the cell and keeping the old value (the convert / clear dialog).
 */
export function convertCell(
  from: Field,
  to: Field,
  value: CellValue,
  ctx: ValueContext,
): CellValue {
  if (isEmpty(value)) return null;
  // Links to rows of another database mean nothing against a different target.
  if (from.type === "relation" && to.type === "relation")
    return from.target === to.target ? value : null;
  if (from.type === to.type && from.type !== "select" && from.type !== "multiSelect") return value;
  const text = cellText(from, value, ctx);
  switch (to.type) {
    case "number":
      return typeof value === "number" ? value : readCell(to, text, ctx);
    case "rating":
      return readCell(to, typeof value === "number" ? String(value) : text, ctx);
    case "checkbox":
      return typeof value === "boolean" ? value : readCell(to, text, ctx);
    case "date":
      // Already a date (created at, a formula of dates), or a text that names one.
      return isDate(from) && typeof value === "string" && !Number.isNaN(toTime(value))
        ? value
        : readCell(to, typeof value === "string" ? value : text, ctx);
    case "select":
    case "multiSelect": {
      if (from.type !== "select" && from.type !== "multiSelect") return readCell(to, text, ctx);
      // Every option by itself: a label can hold a comma.
      const ids = new Set(
        (Array.isArray(value) ? value : [value]).flatMap(
          (id) => optionFor(to, cellText(from, one(from, id), ctx), ctx)?.id ?? [],
        ),
      );
      if (ids.size === 0) return null;
      return to.type === "select" ? ([...ids][0] ?? null) : [...ids];
    }
    case "text":
    case "url":
    case "email":
    case "phone":
    case "person":
      return text;
    default:
      return null;
  }
}

const isDate = (f: Field): boolean =>
  f.type === "createdAt" || f.type === "updatedAt" || computedType(f) === "date";

/** One option id as a value of its own field. */
const one = (from: Field, id: unknown): CellValue =>
  from.type === "multiSelect" ? [String(id)] : String(id);

/** What a type change would do to existing data (shown before the user chooses "convert" or "clear"). */
export interface ConversionPreview {
  readonly total: number;
  readonly converted: number;
  readonly lost: number;
  /** Up to 5 values that cannot be converted. */
  readonly examples: readonly string[];
}

/** Count what survives converting `from` → `to` over `rows`. */
export function previewConversion(
  rows: readonly Row[],
  from: Field,
  to: Field,
  ctx: ValueContext,
): ConversionPreview {
  let total = 0;
  let converted = 0;
  const examples: string[] = [];
  for (const row of rows) {
    const v = row.values[from.id] ?? null;
    if (isEmpty(v)) continue;
    total++;
    if (convertCell(from, to, v, ctx) === null) {
      if (examples.length < 5) examples.push(cellText(from, v, ctx));
    } else converted++;
  }
  return { total, converted, lost: total - converted, examples };
}
