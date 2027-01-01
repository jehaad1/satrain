import type { SheetCell } from "../grid.ts";
import { elements, first, textOf, type XmlElement } from "../xml.ts";
import { dateFormatId, serialToIso } from "./dates.ts";
import { BUILTIN_NUMBERS, showNumber } from "./format.ts";

/** What a workbook had that a table does not hold, counted while it is read. */
export interface Tally {
  formulas: number;
  merged: number;
  hiddenSheets: number;
  truncated: number;
  errors: number;
  comments: number;
  drawings: number;
}

/** What all sheets of a workbook share. */
export interface Book {
  readonly strings: readonly string[];
  readonly formats: readonly Format[];
  readonly system1904: boolean;
  readonly tally: Tally;
  /** Cells that all sheets together may still have: one word far down makes a whole field of empty ones. */
  readonly room: { cells: number };
}

/** How the numbers of a style are written. */
type Format = { readonly date: true } | { readonly code: string };

/** The number format of each cell style. */
export function formatsOf(root: XmlElement | undefined): Format[] {
  const custom = new Map<number, string>();
  for (const f of elements(first(root, "numFmts"), "numFmt")) {
    const id = Number(f.attrs["numFmtId"]);
    if (Number.isInteger(id)) custom.set(id, f.attrs["formatCode"] ?? "");
  }
  const known = new Map<number, Format>();
  return elements(first(root, "cellXfs"), "xf").map((xf) => {
    const id = Number(xf.attrs["numFmtId"] ?? 0);
    const format: Format =
      known.get(id) ??
      (dateFormatId(id, custom)
        ? { date: true }
        : { code: custom.get(id) ?? BUILTIN_NUMBERS.get(id) ?? "General" });
    known.set(id, format);
    return format;
  });
}

/** Zero-based column of a cell reference (`B3` → 1, `AA1` → 26). */
export function columnOf(ref: string): number {
  let n = 0;
  for (const ch of ref) {
    const code = ch.charCodeAt(0);
    if (code < 65 || code > 90) break;
    n = n * 26 + (code - 64);
  }
  return n - 1;
}

/** Text of one `<c>` as the sheet shows it. */
function textIn(c: XmlElement, book: Book): string {
  const { strings, formats, system1904, tally } = book;
  if (first(c, "f")) tally.formulas++;
  const type = c.attrs["t"] ?? "n";
  const v = first(c, "v");
  const raw = v ? textOf(v) : "";
  switch (type) {
    case "inlineStr": {
      const is = first(c, "is");
      return is ? textOf(is) : "";
    }
    case "s":
      return strings[Number(raw)] ?? "";
    case "b":
      return raw === "1" ? "TRUE" : "FALSE";
    case "e":
      tally.errors++;
      return raw;
    case "str":
    case "d":
      return raw;
    default:
  }
  const format = formats[Number(c.attrs["s"] ?? 0)] ?? { code: "General" };
  if ("code" in format) return showNumber(raw, format.code);
  const n = Number(raw);
  return raw === "" || !Number.isFinite(n) ? raw : (serialToIso(n, system1904) ?? raw);
}

interface Area {
  readonly top: number;
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
}

function areaOf(ref: string | undefined): Area | null {
  const m = /^\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/.exec(ref ?? "");
  if (!m) return null;
  const [, a = "", top = "", b = a, bottom = top] = m;
  return {
    top: Number(top) - 1,
    left: columnOf(a),
    bottom: Number(bottom) - 1,
    right: columnOf(b),
  };
}

/** What a sheet holds in one cell, and the text of one sheet that is read. */
const MOST_IN_CELL = 32_767;
const MOST_TEXT = 32_000_000;

/** The start of `text` that a cell holds; no sign is cut in half. */
function fitting(text: string): string {
  if (text.length <= MOST_IN_CELL) return text;
  const last = text.charCodeAt(MOST_IN_CELL - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? MOST_IN_CELL - 1 : MOST_IN_CELL);
}

/** The filled part of a sheet. */
export interface Grid {
  /** Row-major and rectangular; `null` is a place under a merged cell. */
  readonly cells: (SheetCell | null)[][];
  readonly truncated: boolean;
}

/** The cells of `sheetData`: up to the last one with something in it, as sheets keep empty ones that have a style. */
export function readGrid(
  root: XmlElement,
  book: Book,
  links: ReadonlyMap<string, string>,
  most: { readonly rows: number; readonly cols: number },
): Grid {
  const found: string[][] = [];
  let room = MOST_TEXT;
  let truncated = false;
  let height = 0;
  let width = 0;
  for (const row of elements(first(root, "sheetData"), "row")) {
    const r = Number(row.attrs["r"]) - 1;
    if (!Number.isInteger(r) || r < 0) continue;
    for (const c of elements(row, "c")) {
      const col = columnOf(c.attrs["r"] ?? "");
      const whole = col < 0 || (truncated && r >= most.rows) ? "" : textIn(c, book);
      if (whole === "") continue;
      const text = fitting(whole);
      if (text !== whole) truncated = true;
      room -= text.length;
      if (r >= most.rows || col >= most.cols || room < 0) {
        truncated = true;
        continue;
      }
      found[r] ??= [];
      const line = found[r];
      if (line) line[col] = text;
      height = Math.max(height, r + 1);
      width = Math.max(width, col + 1);
    }
  }
  const fits = Math.floor(book.room.cells / Math.max(1, width));
  if (height > fits) {
    truncated = true;
    height = fits;
  }
  book.room.cells -= height * width;
  const cells: (SheetCell | null)[][] = Array.from({ length: Math.max(1, height) }, (_, r) =>
    Array.from({ length: Math.max(1, width) }, (_, c) => ({ text: found[r]?.[c] ?? "" })),
  );
  link(root, cells, links);
  merge(root, cells, book.tally);
  return { cells, truncated };
}

/** Links that lead out of the workbook. */
function link(
  root: XmlElement,
  cells: (SheetCell | null)[][],
  links: ReadonlyMap<string, string>,
): void {
  for (const h of elements(first(root, "hyperlinks"), "hyperlink")) {
    const area = areaOf(h.attrs["ref"]);
    const href = links.get(h.attrs["id"] ?? "");
    const at = area && cells[area.top]?.[area.left];
    if (area && at && href) {
      const row = cells[area.top];
      if (row) row[area.left] = { ...at, href };
    }
  }
}

/** The places a merged cell reaches over; `null` as soon as one of them is not free. */
function placesUnder(
  area: Area,
  bottom: number,
  right: number,
  isFree: (r: number, c: number) => boolean,
): [number, number][] | null {
  const covered: [number, number][] = [];
  for (let r = area.top; r <= bottom; r++)
    for (let c = area.left; c <= right; c++) {
      if (r === area.top && c === area.left) continue;
      if (!isFree(r, c)) return null;
      covered.push([r, c]);
    }
  return covered;
}

/** Merged cells; one that lies over another, or over words, is counted and left alone. */
function merge(root: XmlElement, cells: (SheetCell | null)[][], tally: Tally): void {
  // Merged cells of a real sheet do not overlap: together they look at every place once.
  let looks = 4 * cells.length * (cells[0]?.length ?? 1);
  const isFree = (r: number, c: number): boolean => {
    const under = cells[r]?.[c];
    return --looks >= 0 && under?.text === "" && !under.colspan && !under.rowspan;
  };
  for (const m of elements(first(root, "mergeCells"), "mergeCell")) {
    const area = areaOf(m.attrs["ref"]);
    const at = area && cells[area.top]?.[area.left];
    if (!area || !at) continue; // empty cells outside the filled part
    const bottom = Math.min(area.bottom, cells.length - 1);
    const right = Math.min(area.right, (cells[0]?.length ?? 1) - 1);
    const covered = at.colspan || at.rowspan ? null : placesUnder(area, bottom, right, isFree);
    if (!covered) {
      tally.merged++;
      continue;
    }
    if (covered.length === 0) continue;
    for (const [r, c] of covered) {
      const row = cells[r];
      if (row) row[c] = null;
    }
    const row = cells[area.top];
    if (row)
      row[area.left] = {
        ...at,
        colspan: right - area.left + 1,
        rowspan: bottom - area.top + 1,
      };
  }
}
