import type { CellValue, Field, Row } from "../model.ts";
import { cellOf, isBlank, isFormulaError } from "../values.ts";
import { computeFormulas, type FormulaContext, fieldRefs } from "./index.ts";

type FormulaField = Extract<Field, { type: "formula" }>;

/** What a formula gives, seen on a row whose fields are filled in, or else on any row where it gives something. */
export interface FormulaSample {
  readonly resultType: FormulaField["resultType"];
  readonly row: Row;
  readonly value: CellValue;
}

/** Rows that are asked: enough to meet a full one. */
const TRIES = 50;

/** Which kind of value a formula gives, and an example; `null` where no row gives anything. */
export function tryFormula(
  field: FormulaField,
  rows: readonly Row[],
  fields: readonly Field[],
  ctx: FormulaContext,
): FormulaSample | null {
  const others = fields.filter((f) => f.id !== field.id);
  const names = new Set(fieldRefs(field.expression).map((r) => r.name));
  const read = others.filter((f) => names.has(f.name));
  const cells = { ...ctx, ...(ctx.base ? { computed: ctx.base } : {}) };
  // An empty cell counts as 0 in a sum: such a row says little about the formula.
  const empty = (row: Row): number =>
    read.filter((f) => f.type !== "formula" && isBlank(f, cellOf(row, f, cells))).length;
  const some = rows
    .slice(0, TRIES)
    .map((row) => ({ row, empty: empty(row) }))
    .sort((a, b) => a.empty - b.empty)
    .map((r) => r.row);
  // Text takes every value, so it is the answer only where nothing else fits.
  for (const resultType of ["number", "boolean", "date", "text"] as const) {
    const results = computeFormulas(some, [...others, { ...field, resultType }], ctx);
    for (const row of some) {
      const value = results.get(row.id)?.[field.id];
      if (value === null || value === undefined || value === "" || isFormulaError(value)) continue;
      return { resultType, row, value };
    }
  }
  return null;
}
