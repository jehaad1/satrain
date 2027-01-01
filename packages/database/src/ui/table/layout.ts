import type { Field, View } from "../../model.ts";
import { dateText } from "../../values.ts";
import { COLUMN, widthOf } from "../../view/model.ts";

/** Fixed pixel sizes of the grid (rows are fixed-height so windowing needs no measuring). */
export const GRID = {
  row: 36,
  rowWrap: 76,
  header: 36,
  footer: 36,
  lead: 46,
  groupRow: 32,
} as const;

/** Row, header and footer heights for the main pointer: a finger gets rows of a full touch target. */
export interface GridSizes {
  readonly row: number;
  readonly rowWrap: number;
  readonly header: number;
  readonly footer: number;
  /** Width of the leading cell (select, drag, row menu). */
  readonly lead: number;
}
const COARSE: GridSizes = { row: 44, rowWrap: 80, header: 44, footer: 44, lead: 44 };

/** The grid's sizes for a fine or a coarse pointer. */
export const gridSizes = (coarse: boolean): GridSizes => (coarse ? COARSE : GRID);

/** Width of the leading cell for `rows` rows: the number of the last one fits (a finger sees no numbers). */
export const leadFor = (sizes: GridSizes, rows: number): number =>
  sizes === COARSE ? sizes.lead : sizes.lead + Math.max(0, String(rows).length - 3) * 8;

/** The first column names the row: it gets the room a title needs until someone resizes it. */
const TITLE = 260;
/** The same where the whole table is no wider than a phone: the column after it can be seen. */
const TITLE_NARROW = 180;
const NARROW = 480;

/** What a short value needs; a number, a day or a choice in a wide column pushes the next ones out of view. */
const SHORT = 132;
/** A meeting: a day, when it starts and when it ends. */
const MEETING = 224;
/** The field's icon, its menu and the padding around its name, and the width of a letter of it. */
const HEAD = { rest: 52, letter: 8 } as const;

/** What a day needs as the language writes it: `28 de dez. de 2026` is longer than `Dec 28, 2026`. */
const dayWidth = (locale: string): number => 26 + dateText("2026-12-28", locale, false).length * 7;

/** The width of a column nobody has resized. */
function defaultWidth(field: Field, locale: string): number {
  if (field.type === "date" && field.range) return field.includeTime ? MEETING : COLUMN.default;
  const short =
    field.type === "number" ||
    field.type === "rating" ||
    field.type === "checkbox" ||
    field.type === "select" ||
    (field.type === "date" && field.includeTime !== true);
  if (!short) return COLUMN.default;
  const least = field.type === "date" ? Math.max(SHORT, dayWidth(locale)) : SHORT;
  return Math.min(COLUMN.default, Math.max(least, HEAD.rest + field.name.length * HEAD.letter));
}

/** One column's geometry. */
export interface Column {
  readonly field: Field;
  readonly width: number;
  /** Offset from the inline start of the row (px); frozen columns stick at this offset. */
  readonly offset: number;
  readonly frozen: boolean;
}

/** Columns with widths, cumulative offsets and the frozen flag (first `view.frozenFields` fields stick at the inline start). */
export function columnsOf(
  view: View,
  fields: readonly Field[],
  live: Readonly<Record<string, number>>,
  lead: number = GRID.lead,
  /** Width of the table's own area (0 while it is not known). */
  room = 0,
  locale = "en",
): readonly Column[] {
  let offset: number = lead;
  const narrow = room > 0 && room < NARROW;
  const title = narrow ? TITLE_NARROW : TITLE;
  // On a phone frozen columns would leave no room for the others.
  const frozenCount = narrow ? 0 : (view.frozenFields ?? 0);
  return fields.map((field, i) => {
    const own = i === 0 ? title : defaultWidth(field, locale);
    const width = live[field.id] ?? widthOf(view, field.id, own);
    const col: Column = { field, width, offset, frozen: i < frozenCount };
    offset += width;
    return col;
  });
}

/** Width of the leading cell: where the first column starts. */
const leadOf = (columns: readonly Column[]): number => columns[0]?.offset ?? GRID.lead;

/** Width of the "+" cell after the last column. */
export const ADD_COLUMN = 32;

/** Total row width in px. */
export const totalWidth = (columns: readonly Column[]): number =>
  columns.reduce<number>((sum, c) => sum + c.width, leadOf(columns));

/** CSS grid template of a row. */
export const templateOf = (columns: readonly Column[]): string =>
  `${leadOf(columns)}px ${columns.map((c) => `${c.width}px`).join(" ")}`;

/** How far the end of a table that goes on fades out (`--satrain-space-6`): a cell is in sight when it is clear of it. */
const FADE = 24;

/** Scroll a column into view sideways: out from under the frozen columns, or in from the far edge. */
export function revealColumn(
  scroller: HTMLElement,
  column: Column | undefined,
  frozen: number,
  width: number,
  rtl: boolean,
): void {
  if (!column || column.frozen) return;
  const x = Math.abs(scroller.scrollLeft);
  const start = column.offset - frozen;
  const to = start < x ? start : Math.max(x, column.offset + column.width + FADE - width);
  if (to !== x) scroller.scrollLeft = rtl ? -to : to;
}

/** The items in the window and, wherever they are, the ones that must stay in the page. */
export function windowWith<T>(
  items: readonly T[],
  range: { readonly start: number; readonly end: number },
  keep: readonly (number | undefined)[],
): readonly { readonly item: T; readonly i: number }[] {
  const shown = items
    .slice(range.start, range.end)
    .map((item, k) => ({ item, i: range.start + k }));
  for (const i of new Set(keep)) {
    const item = i === undefined ? undefined : items[i];
    if (i !== undefined && item !== undefined && (i < range.start || i >= range.end))
      shown.push({ item, i });
  }
  return shown;
}
