import type { ColorToken, DateValue, SelectOption } from "../model.ts";
import { numberFormat } from "../values.ts";

const ARABIC_INDIC = /[٠-٩]/g;
const PERSIAN = /[۰-۹]/g;

/** Direction marks, spaces and grouping marks that carry no value. */
const FILLER = /[\u200e\u200f\u061c\u2066-\u2069٬\s'’]/g;
/** Money and percent signs around a number: `$`, `US$`, `€`, `ر.س.`, `SAR`. */
const UNIT =
  /[A-Z]{0,3}\p{Sc}[A-Z]{0,3}|^[A-Z]{3}(?=[\d.+-])|(?<=\d)[A-Z]{3}$|\p{Script=Arabic}\.\p{Script=Arabic}\.?/gu;

/**
 * Read a number the way people and spreadsheets write it: `1,200`, `1.234,56`, `$1,200.00`, `55%` (0.55), `(1,200)`,
 * Arabic-Indic and Persian digits. A single comma before exactly three digits groups them, unless `decimal` says that
 * the comma is the decimal mark. `null` when it is not a number (the old value then stays, no garbage is stored).
 *
 * @example
 * parseNumberInput("١٬٢٣٤٫٥") // 1234.5
 * @since 0.1.0
 */
export function parseNumberInput(
  text: string,
  { decimal }: { readonly decimal?: "," | "." | undefined } = {},
): number | null {
  let s = text
    .replace(ARABIC_INDIC, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(PERSIAN, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(FILLER, "")
    .replace(UNIT, "")
    .replace("٫", ".")
    .replace(/[−–]/, "-");
  const percent = /[%٪]$|^[%٪]/.test(s);
  if (percent) s = s.replace(/[%٪]/, "");
  // Accounting writes a negative amount in brackets.
  const negative = /^\((.*)\)$/.exec(s);
  if (negative?.[1]) s = `-${negative[1]}`;
  const commas = s.split(",").length - 1;
  const dots = s.split(".").length - 1;
  const last = s.lastIndexOf(",") > s.lastIndexOf(".") ? "," : ".";
  let point: "," | "." = last;
  if (commas === 0 || dots === 0) {
    if (dots > 1) point = ",";
    else if (commas > 1) point = ".";
    // One mark before three digits can be either; anything else after it, or a zero before it, makes it the decimal.
    else if (/^[-+]?[1-9]\d{0,2}[.,]\d{3}$/.test(s)) point = decimal ?? ".";
  }
  s = point === "," ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  // 7% is 0.07, not 0.07000000000000001.
  return percent ? Number(`${n}e-2`) || n / 100 : n;
}

/** The decimal mark of a locale when it is a comma: what an ambiguous "1.200" means there. */
export const commaLocale = (locale: string): "," | undefined =>
  numberFormat(locale, {}).format(1.5).includes(",") ? "," : undefined;

/** A stored number as its editor shows it: a percent field holds 0.1 and is written "10". */
export const numberDraft = (value: number, percent: boolean): string =>
  String(percent ? Number((value * 100).toPrecision(15)) : value);

/** A stable, unused id for a new select option. */
export function nextOptionId(options: readonly SelectOption[]): string {
  const used = new Set(options.map((o) => o.id));
  let n = options.length + 1;
  while (used.has(`o${n}`)) n++;
  return `o${n}`;
}

/** Orange is never given unasked: calm it is a brown, bright it shouts beside the others. */
const COLORS: readonly ColorToken[] = [
  "gray",
  "blue",
  "green",
  "purple",
  "pink",
  "yellow",
  "red",
  "teal",
  "indigo",
  "magenta",
  "sky",
];

/** Color for the n-th option (cycles the palette so neighbors differ). */
export const colorForOption = (index: number): ColorToken =>
  COLORS[index % COLORS.length] ?? "gray";

/** `<input type="date|datetime-local">` value of a stored date (datetimes are stored in UTC, edited in local time). */
export function toDateInput(stored: string | undefined, withTime: boolean): string {
  if (!stored) return "";
  if (!withTime) return stored.slice(0, 10);
  const d = new Date(stored);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Stored form of an `<input>` date value (`""` → `undefined`). */
export function fromDateInput(input: string, withTime: boolean): string | undefined {
  if (!input) return undefined;
  if (!withTime) return input.slice(0, 10);
  const d = new Date(input);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

/** Build the cell value from start / end inputs (a range needs a start; an end before the start swaps). */
export function dateCell(
  start: string | undefined,
  end: string | undefined,
): string | DateValue | null {
  if (!start) return null;
  if (!end) return start;
  return end < start ? { start: end, end: start } : { start, end };
}
