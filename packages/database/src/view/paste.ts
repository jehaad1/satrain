import { decimalsOf } from "../csv.ts";
import type { CellValue, Field, Row, SelectOption } from "../model.ts";
import { labelsIn, MARKS, optionFor, readCell } from "../read-cell.ts";
import { cellOf, cellText, isFormulaError, type ValueContext } from "../values.ts";
import { type CopiedCells, pastedValue } from "./clipboard.ts";
import { colorForOption, commaLocale, nextOptionId } from "./input.ts";

/** Fields whose cells can be written from text. */
export const isWritable = (f: Field): boolean =>
  !["formula", "rollup", "createdAt", "updatedAt", "createdBy", "updatedBy"].includes(f.type);

/** Cells as tab-separated text (spreadsheet-compatible; tabs/newlines inside a cell become spaces). */
export function rowsToTsv(
  fields: readonly Field[],
  rows: readonly Row[],
  ctx: ValueContext,
  header = false,
): string {
  const clean = (s: string): string => s.replace(/[\t\r\n]+/g, " ");
  const lines = header ? [fields.map((f) => clean(f.name)).join("\t")] : [];
  for (const row of rows)
    lines.push(
      fields
        .map((f) => {
          const v = cellOf(row, f, ctx);
          return clean(isFormulaError(v) ? v.error : bare(f, cellText(f, v, ctx)));
        })
        .join("\t"),
    );
  return lines.join("\n");
}

/**
 * A value without the marks that only its own display needs; what a person wrote stays as it is. One mark is kept, for
 * the minus behind a currency in Arabic letters: without it plain text draws the minus on the wrong side of the digits.
 */
function bare(field: Field, text: string): string {
  if (field.type === "text") return text;
  const s = text.replace(MARKS, "");
  return text.includes("\u200f") ? s.replace(/\u00a0-/, "\u00a0\u200e-") : s;
}

const escapeHtml = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

/** The same tab-separated text as an HTML table, so that a page or a spreadsheet gets cells and not lines of text. */
export function tsvToHtml(tsv: string): string {
  const cell = (s: string): string => `<td>${escapeHtml(s)}</td>`;
  const lines = tsv.split("\n").map((l) => `<tr>${l.split("\t").map(cell).join("")}</tr>`);
  return `<table><tbody>${lines.join("")}</tbody></table>`;
}

/** What a paste does: updates to existing rows and brand-new rows (beyond the end of the table). */
export interface PastePlan {
  readonly updates: readonly {
    readonly rowId: string;
    readonly patch: Readonly<Record<string, CellValue>>;
  }[];
  readonly creates: readonly Readonly<Record<string, CellValue>>[];
  /** Filled cells the field could not hold (they were left alone). */
  readonly unread: number;
}

/**
 * Plan pasting a text block at (`startRow`, `startCol`): cell (i, j) goes to `rows[startRow + i]` × `fields[startCol + j]`;
 * rows past the end become new rows; columns past the last field are dropped; read-only fields are skipped. Unconvertible
 * text clears nothing (the cell is left alone), so a bad paste never destroys data.
 *
 * @example
 * planPaste(fields, rows, parseCsv(clipboard, "\t").rows, 3, 1, ctx)
 * @since 0.1.0
 */
export function planPaste(
  fields: readonly Field[],
  rows: readonly Row[],
  matrix: readonly (readonly string[])[],
  startRow: number,
  startCol: number,
  ctx: ValueContext,
): PastePlan {
  const marks = decimalsOf(matrix);
  const comma = commaLocale(ctx.locale);
  return plan(fields, rows, matrix, startRow, startCol, (to, text, col) => {
    if (text.trim() === "") return undefined;
    return readCell(to, text, ctx, marks[col] ?? comma) ?? null;
  });
}

/** {@link planPaste} for cells copied in the editor: an empty one empties its target, everything keeps its exact value. */
export function planCells(
  fields: readonly Field[],
  rows: readonly Row[],
  from: readonly Field[],
  matrix: readonly (readonly CellValue[])[],
  startRow: number,
  startCol: number,
  ctx: ValueContext,
): PastePlan {
  const cleared: CellValue = "";
  const made = plan(fields, rows, matrix, startRow, startCol, (to, value, col) => {
    const source = from[col % from.length];
    if (!source) return undefined;
    const next = pastedValue(source, to, value, ctx);
    return next === undefined ? null : (next ?? cleared);
  });
  // An empty cell is `null` in a row; the plan above needs it apart from "could not be read".
  const empty = (patch: Readonly<Record<string, CellValue>>): Record<string, CellValue> =>
    Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === cleared ? null : v]));
  return {
    updates: made.updates.map((u) => ({ ...u, patch: empty(u.patch) })),
    creates: made.creates.map(empty),
    unread: made.unread,
  };
}

/** Walk the pasted block. `read` gives the new value, `undefined` to leave the cell, `null` when it cannot be read. */
function plan<T>(
  fields: readonly Field[],
  rows: readonly Row[],
  matrix: readonly (readonly T[])[],
  startRow: number,
  startCol: number,
  read: (to: Field, cell: T, col: number) => CellValue | undefined,
): PastePlan {
  const updates: { rowId: string; patch: Record<string, CellValue> }[] = [];
  const creates: Record<string, CellValue>[] = [];
  let unread = 0;
  matrix.forEach((line, i) => {
    const patch: Record<string, CellValue> = {};
    line.forEach((cell, col) => {
      const to = fields[startCol + col];
      if (!to || !isWritable(to)) return;
      const next = read(to, cell, col);
      if (next === undefined) return;
      if (next === null) unread++;
      else patch[to.id] = next;
    });
    if (Object.keys(patch).length === 0) return;
    const row = rows[startRow + i];
    if (row) updates.push({ rowId: row.id, patch });
    else creates.push(patch);
  });
  return { updates, creates, unread };
}

/** The longest text that becomes a new choice: a paragraph pasted by mistake is not one. */
const LONGEST_LABEL = 80;

/**
 * The fields of a paste or an import with a new option for every label that has none yet, so that no choice is dropped.
 * Only the fields that changed are returned.
 */
export function withNewOptions(
  targets: readonly (Field | undefined)[],
  matrix: readonly (readonly string[])[],
  ctx: ValueContext,
): readonly Field[] {
  return targets.flatMap((field, col) => {
    if (field?.type !== "select" && field?.type !== "multiSelect") return [];
    let next = field;
    for (const line of matrix)
      for (const label of labelsIn(next, line[col] ?? "", ctx)) {
        if (label.length > LONGEST_LABEL || optionFor(next, label, ctx)) continue;
        next = withOption(next, label);
      }
    return next === field ? [] : [next];
  });
}

type ChoiceField = Extract<Field, { type: "select" | "multiSelect" }>;
const withOption = (
  field: ChoiceField,
  label: string,
  color?: SelectOption["color"],
): ChoiceField => ({
  ...field,
  options: [
    ...field.options,
    {
      id: nextOptionId(field.options),
      label,
      color: color ?? colorForOption(field.options.length),
    },
  ],
});

/** {@link withNewOptions} for cells copied in the editor: the new options keep the color they had. */
export function withCopiedOptions(
  targets: readonly (Field | undefined)[],
  copied: Pick<CopiedCells, "fields" | "rows">,
  ctx: ValueContext,
): readonly Field[] {
  return targets.flatMap((field, col) => {
    if (field?.type !== "select" && field?.type !== "multiSelect") return [];
    const from = copied.fields[col];
    if (!from) return [];
    if (from.type !== "select" && from.type !== "multiSelect") {
      const texts = copied.rows.map((r) => [cellText(from, r[col] ?? null, ctx)]);
      return withNewOptions([field], texts, ctx);
    }
    let next = field;
    for (const row of copied.rows) {
      const value = row[col];
      for (const id of Array.isArray(value) ? value : [value]) {
        const option = from.options.find((o) => o.id === id);
        if (option && !optionFor(next, option.label, ctx))
          next = withOption(next, option.label, option.color);
      }
    }
    return next === field ? [] : [next];
  });
}

/** Split a list into chunks (pasting 5,000 rows creates them 100 at a time). */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
