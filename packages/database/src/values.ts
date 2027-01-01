import { fold, localeDir } from "@satrain/core";
import type { CellValue, DateValue, Field, FieldType, Row } from "./model.ts";

/** Computed values by row and field (formulas); filled by `computeFormulas`. */
export type Computed = ReadonlyMap<string, Readonly<Record<string, CellValue | FormulaErrorValue>>>;

/** A formula that failed: a VALUE shown in the cell, never an exception. */
export interface FormulaErrorValue {
  readonly error: string;
  readonly message: string;
}

/** Is this cell value a formula error? */
export const isFormulaError = (v: unknown): v is FormulaErrorValue =>
  typeof v === "object" && v !== null && "error" in v && "message" in v;

/** Context for reading and comparing cells. */
export interface ValueContext {
  readonly locale: string;
  /** "Now" for relative filters (injected: pure and testable). */
  readonly now: number;
  readonly computed?: Computed;
  /** Display title of a linked row (relation cells); without it the row id is shown. */
  readonly titleOf?: (databaseId: string, rowId: string) => string | null;
  /** Name of a person whose id is stored; without it the id is the name. */
  readonly nameOf?: (userId: string) => string | null | undefined;
}

/** The value of `field` in `row` (stored, computed formula, or row metadata). */
export function cellOf(row: Row, field: Field, ctx: ValueContext): CellValue | FormulaErrorValue {
  switch (field.type) {
    case "createdAt":
      return new Date(row.createdAt).toISOString();
    case "updatedAt":
      return new Date(row.updatedAt).toISOString();
    case "createdBy":
      return row.createdBy ?? null;
    case "updatedBy":
      return row.updatedBy ?? null;
    case "formula":
    case "rollup":
      return ctx.computed?.get(row.id)?.[field.id] ?? null;
    default:
      return row.values[field.id] ?? null;
  }
}

/**
 * Memo of immutable `Intl` formatters (constructing one costs 10–50 µs; a 100k-row search formats millions of cells).
 */
// module-state-ok: memo of immutable Intl formatter objects keyed by locale + options (no per-editor meaning)
const FORMATS = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();

/** A cached `Intl.NumberFormat`. */
export function numberFormat(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `n|${locale}|${JSON.stringify(options)}`;
  let f = FORMATS.get(key) as Intl.NumberFormat | undefined; // as-ok: keys are prefixed by kind
  if (!f) {
    f = new Intl.NumberFormat(locale, options);
    FORMATS.set(key, f);
  }
  return f;
}

/** A cached `Intl.DateTimeFormat`. */
export function dateFormat(
  locale: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = `d|${locale}|${JSON.stringify(options)}`;
  let f = FORMATS.get(key) as Intl.DateTimeFormat | undefined; // as-ok: keys are prefixed by kind
  if (!f) {
    f = new Intl.DateTimeFormat(locale, options);
    FORMATS.set(key, f);
  }
  return f;
}

/** Empty = null, "", [] (and a date without start). */
export function isEmpty(value: CellValue | FormulaErrorValue | undefined): boolean {
  if (value === null || value === undefined || value === "") return true;
  if (Array.isArray(value)) return value.length === 0;
  if (isFormulaError(value)) return false;
  if (typeof value === "object" && "start" in value) return !isText((value as DateValue).start); // as-ok: narrowed by `in`
  return false;
}

/** A stored date can hold anything where its text should be: such a cell is empty. */
const isText = (stored: unknown): boolean => typeof stored === "string" && stored !== "";

/** Does the cell look empty to a person? No stars is no rating, whether nothing or a zero is stored. */
export const isBlank = (field: Field, value: CellValue | FormulaErrorValue | undefined): boolean =>
  isEmpty(value) || (field.type === "rating" && value === 0);

/** ISO date / datetime → epoch ms (date-only = UTC midnight); `NaN` when unparseable. */
export function toTime(iso: string): number {
  if (typeof iso !== "string") return Number.NaN; // what is stored may be no text
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? Date.parse(`${iso}T00:00:00Z`) : Date.parse(iso);
}

/** The first date of a cell (start of a range), as epoch ms. */
export function dateStart(value: CellValue | FormulaErrorValue): number {
  if (typeof value === "string") return toTime(value);
  if (value && typeof value === "object" && !Array.isArray(value) && "start" in value)
    return toTime((value as DateValue).start); // as-ok: narrowed by `in`
  return Number.NaN;
}

/** Date cell → [start, end] epoch ms (end defaults to start). */
export function dateSpan(value: CellValue | FormulaErrorValue): [number, number] | null {
  const start = dateStart(value);
  if (Number.isNaN(start)) return null;
  const end =
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    "end" in value &&
    (value as DateValue).end
      ? toTime((value as DateValue).end as string)
      : start; // as-ok: narrowed by `in`
  return [start, Number.isNaN(end) ? start : end];
}

/** Whether a field's text names the time of day, too. */
const showsTime = (field: Field): boolean =>
  field.type === "date"
    ? field.includeTime === true
    : field.type === "createdAt" || field.type === "updatedAt" || field.type === "formula";

/** A moment as the clock on the viewer's wall has it, counted as if that were UTC. */
export const wallTime = (t: number): number => t - new Date(t).getTimezoneOffset() * 60_000;

/** {@link dateSpan} on the viewer's clock: the days it covers are the days its text names. */
export function wallSpan(
  field: Field,
  value: CellValue | FormulaErrorValue,
): [number, number] | null {
  const span = dateSpan(value);
  if (!span) return null;
  const raw = typeof value === "string" ? value : (value as DateValue).start; // as-ok: dateSpan succeeded on a string or range
  return showsTime(field) && raw.includes("T") ? [wallTime(span[0]), wallTime(span[1])] : span;
}

const CASE_INSENSITIVE = {
  caseSensitive: false,
  ignoreDiacritics: true,
  arabicFolding: "standard" as const,
};

/** Text for searching/comparing: folded like the editor's find (case, diacritics, Arabic letter forms). */
export function foldText(text: string, locale: string): string {
  // ASCII folds to its lower case (checked exhaustively in the tests): the fast path keeps a 100k-row search interactive.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: the range is the point
  if (/^[\x00-\x7f]*$/.test(text)) return text.toLowerCase();
  return fold(text, { ...CASE_INSENSITIVE, locale }).norm;
}

/** Label of a select option (or the raw id when the option was removed). */
export function optionLabel(field: Field, id: string): string {
  if (field.type !== "select" && field.type !== "multiSelect") return id;
  return field.options.find((o) => o.id === id)?.label ?? id;
}

/**
 * Plain text of a cell (search, CSV, sort keys of text-like fields, accessible names).
 * @example
 * ```tsx
 * import { cellText } from "@satrain/database";
 *
 * cellText({ id: "n", name: "Name", type: "text" }, "Satrain", { locale: "en", now: Date.now() });
 * ```
 */
export function cellText(
  field: Field,
  value: CellValue | FormulaErrorValue,
  ctx: ValueContext,
): string {
  if (isFormulaError(value)) return value.error;
  if (value === null || value === undefined) return "";
  switch (field.type) {
    case "checkbox":
      return value === true ? "✓" : "";
    case "number":
    case "rating":
      return typeof value === "number"
        ? numberText(value, ctx.locale, field.type === "number" ? numberOptions(field) : {})
        : String(value);
    case "select":
      return typeof value === "string" ? optionLabel(field, value) : "";
    case "multiSelect":
      return Array.isArray(value) ? value.map((v) => optionLabel(field, String(v))).join(", ") : "";
    case "date":
    case "createdAt":
    case "updatedAt":
      return dateText(value, ctx.locale, field.type === "date" ? field.includeTime === true : true);
    case "files":
      return Array.isArray(value)
        ? value
            .map((f) => (typeof f === "object" ? (f as { name: string }).name : String(f)))
            .join(", ")
        : ""; // as-ok: FileRef
    case "relation":
      return Array.isArray(value)
        ? value.map((id) => ctx.titleOf?.(field.target, String(id)) ?? String(id)).join(", ")
        : "";
    case "rollup":
      return rollupIsDate(field) ? dateText(value, ctx.locale, false) : plainComputed(value, ctx);
    case "formula":
      if (field.resultType === "date" && typeof value === "string")
        return dateText(value, ctx.locale, true);
      return plainComputed(value, ctx);
    case "person":
    case "createdBy":
    case "updatedBy":
      return (Array.isArray(value) ? value : [value])
        .map((id) => ctx.nameOf?.(String(id)) ?? String(id))
        .join(", ");
    default:
      if (Array.isArray(value)) return value.join(", ");
      if (typeof value === "object") return dateText(value, ctx.locale, false);
      return String(value);
  }
}

/** A rollup of dates (earliest/latest) is a date; every other function yields a number. */
export const rollupIsDate = (field: Field): boolean =>
  field.type === "rollup" && (field.fn === "earliest" || field.fn === "latest");

function plainComputed(value: CellValue, ctx: ValueContext): string {
  return typeof value === "number"
    ? numberText(value, ctx.locale, {})
    : Array.isArray(value)
      ? value.join(", ")
      : String(value);
}

/** What a computed field produces (`null` for stored fields): lets sort/filter/aggregate treat formulas and rollups alike. */
export function computedType(field: Field): "number" | "text" | "boolean" | "date" | null {
  if (field.type === "formula") return field.resultType;
  if (field.type === "rollup") return rollupIsDate(field) ? "date" : "number";
  return null;
}

/** `Intl.NumberFormat` options for a number field. */
export function numberOptions(field: Extract<Field, { type: "number" }>): Intl.NumberFormatOptions {
  const precision = field.precision;
  const digits =
    precision === undefined
      ? {}
      : { minimumFractionDigits: precision, maximumFractionDigits: precision };
  switch (field.format) {
    case "currency":
      return { style: "currency", currency: field.currency ?? "USD", ...digits };
    case "percent":
      // Without a set precision, what is there is shown: 12.5% is not 13%.
      return { style: "percent", maximumFractionDigits: 2, ...digits };
    case "scientific":
      return { notation: "scientific", ...digits };
    default:
      return digits;
  }
}

// module-state-ok: a constant pattern without the "g" state
const MARK = /[\u200e\u200f\u061c]/g;

/**
 * A number as its field shows it. A right-to-left language writes it in the order every line shares, left to right:
 * sign, currency, digits (`ر.س. -45.25` with a currency in its own letters). Its own patterns put the currency of a debt on the other side than that of a credit.
 */
function numberText(value: number, locale: string, options: Intl.NumberFormatOptions): string {
  const format = numberFormat(locale, options);
  if (localeDir(locale) !== "rtl") return format.format(value);
  let sign = "";
  let currency = "";
  let digits = "";
  for (const { type, value: part } of format.formatToParts(value)) {
    const text = part.replace(MARK, "");
    if (type === "minusSign") sign = text;
    else if (type === "currency") currency = text;
    else if (type !== "literal") digits += text;
  }
  // Letters of a right-to-left script would pull the digits after them to their other side. Who reads from the right
  // meets the digits first, so the minus stands at the digits, not behind the currency. U+20C1 is the sign of the riyal.
  if (/\p{Script=Arabic}|\p{Script=Hebrew}|\u{20c1}/u.test(currency))
    return `${currency}\u200f\u200e\u00a0${sign}${digits}`;
  return `${sign}${currency}${currency ? "\u00a0" : ""}${digits}`;
}

/** Fields whose values read from left to right in every language: numbers, phone numbers and addresses. */
export const readsLtr = (field: Field): boolean =>
  field.type === "number" ||
  field.type === "phone" ||
  field.type === "url" ||
  field.type === "email" ||
  computedType(field) === "number";

/** {@link cellText} for a place inside other words: a number or a phone number keeps its order in an Arabic line. */
export function inlineText(
  field: Field,
  value: CellValue | FormulaErrorValue,
  ctx: ValueContext,
): string {
  return isolated(field, cellText(field, value, ctx), ctx.locale);
}

/** The text of a field's value, closed off from the direction of the words around it where that matters. */
export const isolated = (field: Field, text: string, locale: string): string =>
  text !== "" && readsLtr(field) && localeDir(locale) === "rtl" ? `\u2066${text}\u2069` : text;

/**
 * Localized text of a date / range. Date-only values read as calendar dates; datetimes show in the viewer's zone. What
 * both ends share is said once: `Mar 11, 2026, 1:00 – 3:00 PM`, `Mar 11 – 14, 2026`.
 */
export function dateText(
  value: CellValue | FormulaErrorValue,
  locale: string,
  withTime: boolean,
): string {
  const span = dateSpan(value);
  if (!span) return typeof value === "string" ? value : "";
  const raw = typeof value === "string" ? value : (value as DateValue).start; // as-ok: dateSpan succeeded on a string or range
  const timed = withTime && raw.includes("T");
  // Arabic's "medium" date is digits only (06/03/2026); its "long" one names the month as "medium" does elsewhere.
  const dateStyle = /^ar\b/i.test(locale) ? "long" : "medium";
  const fmt = dateFormat(
    locale,
    timed ? { dateStyle, timeStyle: "short" } : { dateStyle, timeZone: "UTC" },
  );
  const [start, end] = span;
  if (start === end) return fmt.format(start);
  // An end before its start is wrong, and seen as it is: a range would be refused or turned around.
  return end > start ? fmt.formatRange(start, end) : `${fmt.format(start)} – ${fmt.format(end)}`;
}

/** Field types whose values compare as numbers. */
const isNumeric = (t: FieldType): boolean => t === "number" || t === "rating";
/** Field types whose values compare as dates. */
const isDateType = (t: FieldType): boolean =>
  t === "date" || t === "createdAt" || t === "updatedAt";

/**
 * Total order for sorting: returns `null` when either side is empty (empties always sort last, in both directions:
 * the caller handles that), otherwise <0, 0, >0. Errors sort after values; choices compare by the order of their list,
 * text with a numeric-aware collator. `ctx` gives the names of people and the titles of linked rows.
 */
export function compareCells(
  field: Field,
  a: CellValue | FormulaErrorValue,
  b: CellValue | FormulaErrorValue,
  collator: Intl.Collator,
  ctx?: ValueContext,
): number | null {
  // A box nobody has touched is an unchecked box.
  if (field.type === "checkbox") return Number(a === true) - Number(b === true);
  if (isBlank(field, a) || isBlank(field, b)) return null;
  const ea = isFormulaError(a);
  const eb = isFormulaError(b);
  if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;
  const computed = computedType(field);
  if (isNumeric(field.type) || computed === "number") return Number(a) - Number(b);
  if (isDateType(field.type) || computed === "date") return dateStart(a) - dateStart(b);
  if (computed === "boolean") return Number(a === true) - Number(b === true);
  if (field.type === "select" || field.type === "multiSelect") {
    const [x, y] = [optionPlaces(field, a), optionPlaces(field, b)];
    for (let i = 0; i < Math.min(x.length, y.length); i++) {
      const by = (x[i] ?? 0) - (y[i] ?? 0);
      if (by !== 0) return by;
    }
    return x.length - y.length;
  }
  const words = ctx ?? { locale: collator.resolvedOptions().locale, now: 0 };
  return collator.compare(cellText(field, a, words), cellText(field, b, words));
}

/** Where the choices of a cell stand in the list of their field; one that was removed from it stands last. */
function optionPlaces(
  field: Extract<Field, { type: "select" | "multiSelect" }>,
  value: CellValue | FormulaErrorValue,
): readonly number[] {
  return (Array.isArray(value) ? value : [value])
    .map((id) => field.options.findIndex((o) => o.id === id))
    .map((at) => (at < 0 ? field.options.length : at))
    .sort((a, b) => a - b);
}
