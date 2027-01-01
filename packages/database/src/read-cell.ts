import { isAllowedUrl } from "@satrain/core";
import type { CellValue, Field, FileRef, SelectOption } from "./model.ts";
import { foldText, type ValueContext } from "./values.ts";
import { dateCell, parseNumberInput } from "./view/input.ts";
import { latin, readClock, readDay } from "./view/read-date.ts";

/** Marks that only steer the direction of a line: `Intl` writes them around numbers and dates. */
export const MARKS: RegExp = /[\u200e\u200f\u061c\u2066-\u2069]/g;
const ISO = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;

/** One moment: an ISO day or datetime, or a day the way people write it, with a time after it or not. */
function readMoment(text: string, ctx: ValueContext): string | null {
  const s = latin(text.replace(MARKS, "")).replace(/\s+/g, " ").trim();
  const iso = ISO.exec(s);
  if (iso) {
    const day = readDay(s.slice(0, 10), ctx);
    // A sheet writes a day without a time as midnight.
    if (day && /^.{10}[T ]00:00(:00(\.0+)?)?Z?$/.test(s)) return day;
    const ms = Date.parse(s.replace(" ", "T"));
    return day && !Number.isNaN(ms) ? new Date(ms).toISOString() : null;
  }
  const day = readDay(s, ctx) ?? readDay(s.replace(/^\p{L}+[,،]\s*/u, ""), ctx);
  if (day) return day;
  const timed = /^(.*?)[,،]?\s(?:(?:at|في)\s)?(\d{1,2}[:.]\d{2}\s?(?:am|pm|ص|م)?)$/iu.exec(s);
  const on = timed && readDay(timed[1] ?? "", ctx);
  const clock = timed && readClock(timed[2] ?? "");
  return on && clock ? new Date(`${on}T${clock}`).toISOString() : null;
}

/**
 * A range as `Intl` writes it, where what both ends share is said once: `Mar 11, 2026, 1:00 – 3:00 PM`,
 * `Mar 11 – 14, 2026`, `11–14 مارس 2026`. Each end gets back what it lacks.
 */
function readShortRange(text: string, ctx: ValueContext): CellValue {
  const parts = latin(text.replace(MARKS, "")).split(/\s*[–—]\s*|\s+-\s+/);
  const [a = "", b = ""] = parts;
  if (parts.length !== 2) return null;
  const clock = /^(\d{1,2}[:.]\d{2})\s?(am|pm|ص|م)?(?:\sUhr)?$/iu.exec(b);
  if (clock) {
    const start = readMoment(clock[2] && !/(am|pm|ص|م)$/iu.test(a) ? `${a} ${clock[2]}` : a, ctx);
    if (!start?.includes("T")) return null;
    const on = new Date(start);
    const time = readClock(`${clock[1]} ${clock[2] ?? ""}`.trim());
    if (!time) return null;
    on.setHours(Number(time.slice(0, 2)), Number(time.slice(3)), 0, 0);
    return dateCell(start, on.toISOString());
  }
  const month = /\p{L}{3,}\.?/u;
  const end = readDay(month.test(b) ? b : `${month.exec(a)?.[0] ?? ""} ${b}`, ctx);
  if (!end) return null;
  const only = /^(\d{1,2})\.?$/.exec(a);
  const inYear = (year: number): string | null =>
    readDay(`${a}${a.endsWith(".") ? "" : " "}${year}`, ctx);
  const year = Number(end.slice(0, 4));
  let start = only
    ? readDay(`${end.slice(0, 8)}${only[1]}`, ctx)
    : /\d{4}/.test(a)
      ? readDay(a, ctx)
      : inYear(year);
  // `Dec 28 – Jan 3, 2027`
  if (start && start > end && !only && !/\d{4}/.test(a)) start = inYear(year - 1);
  return start ? dateCell(start, end) : null;
}

/** A date or a range (`a – b`, or `a/b` as ISO writes it and as our own CSV does). `null` when it is none. */
export function readDate(text: string, ctx: ValueContext): CellValue {
  if (text.length > 200) return null; // no date is that long, and looking for one in a whole page takes seconds
  const one = readMoment(text, ctx);
  if (one) return one;
  const short = readShortRange(text, ctx);
  if (short) return short;
  const parts = text.split(/\s+[–—-]\s+|(?<=\d|Z)\/(?=\d{4}-)/);
  if (parts.length !== 2) return null;
  const [start, end] = parts.map((p) => readMoment(p, ctx));
  return start && end ? dateCell(start, end) : null;
}

const YES = ["true", "yes", "y", "1", "✓", "✔", "☑", "x", "[x]", "نعم", "صح"];
const NO = ["false", "no", "n", "0", "☐", "✗", "✘", "[ ]", "لا", "خطأ"];

/** Files as our CSV writes them: `name (address)`, one after another. */
function readFiles(text: string): readonly FileRef[] | null {
  const parts = text.split(/ \((https?:\/\/\S+?)\)(?:, |$)/); // name, address, name, address, what is left
  const files = parts.flatMap((url, i) => {
    const before = i % 2 === 1 ? (parts[i - 1] ?? "") : "";
    const name = before.slice(before.lastIndexOf("\n") + 1);
    return name && isAllowedUrl(url) ? [{ name, url }] : [];
  });
  return files.length > 0 ? files : null;
}

/** Labels written in one cell of a choice field: the whole text when it is an option, otherwise its parts. */
export function labelsIn(
  field: Extract<Field, { type: "select" | "multiSelect" }>,
  text: string,
  ctx: ValueContext,
): readonly string[] {
  const whole = text.trim();
  if (whole === "") return [];
  if (field.type === "select" || optionFor(field, whole, ctx)) return [whole];
  // A label can hold a comma ("Riyadh, KSA"): the most parts that are an option together are one label.
  const parts = whole.split(/((?<!\s)\s*[,;،؛]\s*)/); // parts, and between them what parts them
  const longest = Math.max(1, ...field.options.map((o) => o.label.split(/[,;،؛]/).length)) * 2 - 1;
  const labels: string[] = [];
  for (let i = 0; i < parts.length; ) {
    let size = Math.min(longest, parts.length - i);
    while (size > 1 && !optionFor(field, parts.slice(i, i + size).join(""), ctx)) size -= 2;
    labels.push(parts.slice(i, i + size).join(""));
    i += size + 1;
  }
  return labels.filter(Boolean);
}

/** The option with this label (case, accents and Arabic letter forms do not matter), or with this id. */
export function optionFor(
  field: Extract<Field, { type: "select" | "multiSelect" }>,
  label: string,
  ctx: ValueContext,
): SelectOption | undefined {
  const wanted = foldText(label, ctx.locale);
  return field.options.find((o) => foldText(o.label, ctx.locale) === wanted || o.id === label);
}

/**
 * What a text says in a field: the reverse of {@link cellText} and of a CSV cell, and the ways people and spreadsheets
 * write numbers, dates and choices. `null` when the field cannot hold it.
 *
 * @example
 * readCell({ id: "n", name: "Price", type: "number" }, "$1,200.00", ctx) // 1200
 */
export function readCell(
  field: Field,
  text: string,
  ctx: ValueContext,
  decimal?: "," | ".",
): CellValue {
  const s = text.trim();
  if (s === "") return null;
  switch (field.type) {
    case "text":
      return text;
    case "url":
    case "email":
    case "phone":
      return s;
    case "person": {
      const people = s
        .split(";")
        .map((p) => p.trim())
        .filter(Boolean);
      return people.length > 1 ? people : s;
    }
    case "number":
      return parseNumberInput(s, { decimal });
    case "rating": {
      const n = parseNumberInput(s, { decimal });
      const stars = n ?? (/^[★☆]+$/.test(s) ? s.replace(/☆/g, "").length : null);
      return stars === null ? null : Math.max(0, Math.min(field.max ?? 5, Math.round(stars)));
    }
    case "checkbox": {
      const word = s.toLocaleLowerCase();
      return YES.includes(word) ? true : NO.includes(word) ? false : null;
    }
    case "date":
      return readDate(s, ctx);
    case "select":
    case "multiSelect": {
      const ids = new Set(
        labelsIn(field, s, ctx).flatMap((l) => optionFor(field, l, ctx)?.id ?? []),
      );
      if (ids.size === 0) return null;
      return field.type === "select" ? ([...ids][0] ?? null) : [...ids];
    }
    case "files":
      return readFiles(s);
    default:
      return null;
  }
}

/** Does a column write its decimals with a comma ("1,5")? Told by all of it: "1,200" alone would be twelve hundred. */
export function decimalOf(values: readonly string[]): "," | "." | undefined {
  let mark: "," | "." | undefined;
  for (const v of values) {
    const s = v.replace(MARKS, "");
    const comma = /,(\d+)\D*$/.exec(s);
    const dot = /\.(\d+)\D*$/.exec(s);
    const [c, d] = [s.lastIndexOf(","), s.lastIndexOf(".")];
    if (c >= 0 && d >= 0) mark = c > d ? "," : ".";
    else if (comma && comma[1]?.length !== 3 && s.split(",").length === 2) mark = ",";
    else if (dot && dot[1]?.length !== 3 && s.split(".").length === 2) mark = ".";
    if (mark) return mark;
  }
  return undefined;
}
