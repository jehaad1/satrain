import { startsFormula } from "@satrain/core";
import type { CellValue, Field, FileRef, Row } from "./model.ts";
import { decimalOf, readCell, readDate } from "./read-cell.ts";
import { cellOf, cellText, isEmpty, isFormulaError, type ValueContext } from "./values.ts";
import { colorForOption } from "./view/input.ts";

/** Hard limits for imports (a pasted 5,000-row sheet is fine; a 2 GB file is not). */
export const CSV_LIMITS = { rows: 100_000, columns: 200, cellLength: 100_000 } as const;

/** Parsed table: first row is the header. */
export interface CsvTable {
  readonly delimiter: string;
  readonly rows: readonly (readonly string[])[];
  /** True when the limits cut the input short. */
  readonly truncated: boolean;
}

/** Pick the delimiter that splits the first line into the most columns (`,` `;` tab). */
export function detectDelimiter(text: string): string {
  // What is inside quotes divides nothing.
  const first = text.replace(/"[^"]*"/g, "").split(/\r?\n|\r/, 1)[0] ?? "";
  const scores = [",", ";", "\t"].map((d) => [d, first.split(d).length] as const);
  return scores.reduce((best, s) => (s[1] > best[1] ? s : best))[0];
}

/**
 * RFC 4180 parser: quoted fields with embedded delimiters / quotes (`""`) / newlines, CRLF or LF, optional BOM.
 * Also parses TSV pasted from a spreadsheet (`delimiter: "\t"`). Linear time; limits cap rows, columns and cell size.
 *
 * @example
 * parseCsv('a,b\n"x, y",2').rows // [["a","b"],["x, y","2"]]
 * @since 0.1.0
 */
export function parseCsv(input: string, delimiter?: string): CsvTable {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const d = delimiter ?? detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let truncated = false;
  const endCell = (): void => {
    if (row.length >= CSV_LIMITS.columns) truncated = true;
    else if (cell.length > CSV_LIMITS.cellLength) {
      truncated = true;
      row.push(cell.slice(0, CSV_LIMITS.cellLength));
    } else row.push(cell);
    cell = "";
  };
  const endRow = (): void => {
    endCell();
    if (rows.length < CSV_LIMITS.rows) rows.push(row);
    else truncated = true;
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (quoted) {
      if (c === '"') {
        if (text.charAt(i + 1) === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === d) endCell();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text.charAt(i + 1) === "\n") i++;
      endRow();
    } else cell += c;
  }
  if (cell !== "" || row.length > 0) endRow();
  return { delimiter: d, rows: rows.filter((r) => r.length > 1 || (r[0] ?? "") !== ""), truncated };
}

/**
 * Cells that a spreadsheet would run as a formula (`=`, `+`, `-`, `@`, also in full width, tab, CR) get a leading `'` so an exported
 * file cannot execute anything when opened (CSV injection). Numbers are exempt (`-5` is data).
 */
export const guardFormula = (s: string): string => (startsFormula(s) ? `'${s}` : s);

/** The text that {@link guardFormula} was given. */
const unguard = (s: string): string =>
  s.startsWith("'") && startsFormula(s.slice(1)) ? s.slice(1) : s;

/** Every separator counts: which one a spreadsheet goes by depends on the country it is set to. */
const quote = (s: string, d: string): string =>
  s.includes(d) || /[",;\t\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;

/** Options of {@link exportCsv}. */
export interface CsvExportOptions {
  readonly delimiter?: "," | ";" | "\t";
  /** Prefix a UTF-8 BOM (Excel needs it for Arabic). Default true. */
  readonly bom?: boolean;
}

/** Raw (not localized) text of a cell for interchange: ISO dates, plain numbers, option labels. */
function raw(field: Field, value: ReturnType<typeof cellOf>, ctx: ValueContext): string {
  if (isFormulaError(value)) return value.error;
  if (isEmpty(value)) return "";
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (field.type === "date" || field.type === "createdAt" || field.type === "updatedAt") {
    if (typeof value === "string") return value;
    if (value && typeof value === "object" && !Array.isArray(value) && "start" in value)
      return typeof value.end === "string" ? `${value.start}/${value.end}` : value.start;
  }
  // People and files stay apart when the file is read again; a file kept in the document has no address to write.
  if (field.type === "person" && Array.isArray(value)) return value.join("; ");
  if (field.type === "files" && Array.isArray(value))
    return (value as readonly FileRef[]) // as-ok: files field
      .map((f) => (/^https?:/i.test(f.url) ? `${f.name} (${f.url})` : f.name))
      .join(", ");
  return cellText(field, value, ctx);
}

/**
 * Export rows as CSV (fields in the given order, header = field names). Quoting is RFC 4180; text cells that start
 * with `= + - @` are neutralized ({@link guardFormula}).
 *
 * @example
 * const csv = exportCsv(fields, rows, { locale: "en", now: 0 });
 * @since 0.1.0
 */
export function exportCsv(
  fields: readonly Field[],
  rows: readonly Row[],
  ctx: ValueContext,
  options: CsvExportOptions = {},
): string {
  const d = options.delimiter ?? ",";
  const lines = [fields.map((f) => quote(guardFormula(f.name), d)).join(d)];
  for (const row of rows) {
    lines.push(
      fields
        .map((f) => {
          const v = cellOf(row, f, ctx);
          const text = raw(f, v, ctx);
          return quote(typeof v === "number" ? text : guardFormula(text), d);
        })
        .join(d),
    );
  }
  return `${options.bom === false ? "" : "﻿"}${lines.join("\r\n")}\r\n`;
}

/** A number a sheet writes: grouped or not, with money or percent signs. */
const NUMBER =
  /^[-+(]?\s*(?:[A-Z]{0,3}\p{Sc}\s*)?[-+]?\d[\d.,\s٫٬]*(?:%|\s*[A-Z]{0,3}\p{Sc})?\)?$/u;
/** Digits that are a name and not an amount: a phone number, a postal code, a card number. */
const CODE = /^\+|^0\d|\d{16}|\d\s\d(?!\d\d(?:\D|$))/;
/** `$`, `US$`, `€` and their currencies. */
const MONEY: Readonly<Record<string, string>> = {
  $: "USD",
  US$: "USD",
  "€": "EUR",
  "£": "GBP",
  "¥": "JPY",
  "₹": "INR",
  "⃁": "SAR",
};

/** The number field a column of texts makes, or `null` when it holds something else. */
function numberField(values: readonly string[], base: Pick<Field, "id" | "name">): Field | null {
  const number: Field = { ...base, type: "number" };
  const decimal = decimalOf(values);
  if (!values.every((v) => v.length < 200 && NUMBER.test(v) && !CODE.test(v))) return null;
  if (!values.every((v) => readCell(number, v, NOWHERE, decimal) !== null)) return null;
  if (values.every((v) => v.endsWith("%"))) {
    const digits = values.reduce(
      (most, v) => Math.max(most, /[.,](\d+)%$/.exec(v)?.[1]?.length ?? 0),
      0,
    );
    return { ...number, format: "percent", ...(digits > 0 ? { precision: digits } : {}) };
  }
  const signs = new Set(values.map((v) => /[A-Z]{0,3}\p{Sc}/u.exec(v)?.[0] ?? ""));
  const currency = signs.size === 1 ? MONEY[[...signs][0] ?? ""] : undefined;
  return currency ? { ...number, format: "currency", currency } : number;
}

/** Dates are guessed only from the forms that say the same everywhere. */
const DATE = /^\d{4}-\d{2}-\d{2}(?:[T ][\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?(?:\/\d{4}-.*)?$/;
const NOWHERE: ValueContext = { locale: "en", now: 0 };

/** Guess field types from a header + sample rows (number, checkbox, date, select when few repeated values, else text). */
export function inferFields(
  table: readonly (readonly string[])[],
  newId: () => string,
): readonly Field[] {
  const [header = [], ...body] = table;
  return header.map((title, col) => {
    const values = body.map((r) => (r[col] ?? "").trim()).filter(Boolean);
    const name = title.trim() || `Column ${col + 1}`;
    const id = newId();
    const number = values.length > 0 ? numberField(values, { id, name }) : null;
    if (number) return number;
    if (values.length > 0 && values.every((v) => /^(true|false|yes|no)$/i.test(v)))
      return { id, name, type: "checkbox" } as const;
    if (values.length > 0 && values.every((v) => DATE.test(v) && readDate(v, NOWHERE) !== null)) {
      const read = values.map((v) => JSON.stringify(readDate(v, NOWHERE)));
      return {
        id,
        name,
        type: "date",
        ...(read.some((v) => v.includes("T")) ? { includeTime: true } : {}),
        ...(read.some((v) => v.includes("{")) ? { range: true } : {}),
      } as const;
    }
    const distinct = [...new Set(values)];
    if (values.length >= 6 && distinct.length <= 8 && distinct.length * 2 <= values.length) {
      return {
        id,
        name,
        type: "select",
        options: distinct.map((label, i) => ({
          id: `o${i + 1}`,
          label,
          color: colorForOption(i),
        })),
      } as const;
    }
    return { id, name, type: "text" } as const;
  });
}

/** Turn parsed strings into typed cell values for the given fields (column i → fields[i]; unconvertible cells are left empty). */
export function cellsFromStrings(
  fields: readonly Field[],
  line: readonly string[],
  ctx: ValueContext,
  /** The decimal mark of each column, when all of it is known ({@link decimalsOf}). */
  decimals: readonly ("," | "." | undefined)[] = [],
): Readonly<Record<string, CellValue>> {
  const values: Record<string, CellValue> = {};
  fields.forEach((f, i) => {
    const v = readCell(f, unguard(line[i] ?? ""), ctx, decimals[i]);
    if (v !== null) values[f.id] = v;
  });
  return values;
}

/** The decimal mark each column of a table uses. */
export const decimalsOf = (
  rows: readonly (readonly string[])[],
): readonly ("," | "." | undefined)[] =>
  Array.from({ length: Math.max(0, ...rows.slice(0, 1000).map((r) => r.length)) }, (_, col) =>
    decimalOf(rows.map((r) => r[col] ?? "")),
  );
