import type { ProseNode, Transaction } from "../../kernel/index.ts";
import { addColumn, TableMap, type TableRect } from "../../kernel/tables.ts";
import { insertRow } from "./rows.ts";

/** The rectangle covering a whole table (what `addRow` / `addColumn` expect), or `null` when `pos` is not a table. */
export function wholeTable(doc: ProseNode, tablePos: number): TableRect | null {
  if (!Number.isInteger(tablePos) || tablePos < 0 || tablePos >= doc.content.size) return null;
  const table = doc.nodeAt(tablePos);
  if (table?.type.spec["tableRole"] !== "table") return null;
  const map = TableMap.get(table);
  return {
    left: 0,
    top: 0,
    right: map.width,
    bottom: map.height,
    tableStart: tablePos + 1,
    map,
    table,
  };
}

/** Which of the first row and the first column of a table are headers. */
export interface HeaderLines {
  readonly row: boolean;
  readonly column: boolean;
}

const isHeader = (table: ProseNode, pos: number | undefined): boolean =>
  pos !== undefined && table.nodeAt(pos)?.type.spec["tableRole"] === "header_cell";

/** Read {@link HeaderLines}. A table of one row (or column) of headers has a header row (or column), not both. */
export function headerLines(rect: TableRect): HeaderLines {
  const { map, table } = rect;
  let row = true;
  let column = true;
  for (let c = 0; c < map.width; c++) if (!isHeader(table, map.map[c])) row = false;
  for (let r = 0; r < map.height; r++) if (!isHeader(table, map.map[r * map.width])) column = false;
  if (row && column && map.height === 1) column = false;
  else if (row && column && map.width === 1) row = map.height === 1;
  return { row, column };
}

/**
 * A header row is the FIRST row and a header column the FIRST column, whatever moved there: after lines were added,
 * moved or removed, the cells get the kind their place asks for.
 */
export function keepHeaders(tr: Transaction, tablePos: number, before: HeaderLines): void {
  if (!before.row && !before.column) return;
  const rect = wholeTable(tr.doc, tablePos);
  if (!rect) return;
  const { map, table, tableStart } = rect;
  const types = table.type.schema.nodes;
  const done = new Set<number>();
  for (let r = 0; r < map.height; r++)
    for (let c = 0; c < map.width; c++) {
      const pos = map.map[r * map.width + c];
      if (pos === undefined || done.has(pos)) continue;
      done.add(pos);
      const cell = table.nodeAt(pos);
      const want = (before.row && r === 0) || (before.column && c === 0);
      const type = types[want ? "tableHeader" : "tableCell"];
      // Only lines the headers are about: a single header cell someone set in the middle stays.
      const nearby = r <= 1 || c <= 1;
      if (cell && type && cell.type !== type && (want || nearby))
        tr.setNodeMarkup(tableStart + pos, type, cell.attrs);
    }
}

/** What a new cell takes over from the cell beside it: a column aligned to the end stays aligned to the end. */
function inherit(tr: Transaction, tablePos: number, axis: "row" | "column", index: number): void {
  const rect = wholeTable(tr.doc, tablePos);
  if (!rect) return;
  const { map, table, tableStart } = rect;
  if (axis === "row") {
    const from = index > 1 ? index - 1 : index + 1 < map.height ? index + 1 : index - 1;
    for (let c = 0; c < map.width; c++) {
      const pos = map.map[index * map.width + c];
      const beside = map.map[from * map.width + c];
      if (pos === undefined || beside === undefined || pos === beside) continue;
      const cell = table.nodeAt(pos);
      const align = table.nodeAt(beside)?.attrs["align"] ?? null;
      if (cell && align && cell.attrs["align"] === null)
        tr.setNodeMarkup(tableStart + pos, undefined, { ...cell.attrs, align });
    }
    return;
  }
  // A new column in a table whose columns are sized gets a size too, or it would take all the room that is left.
  const widths: (number | null)[] = [];
  for (let c = 0; c < map.width; c++) {
    const pos = map.map[c] ?? 0;
    const own = table.nodeAt(pos)?.attrs["colwidth"] as readonly number[] | null | undefined; // as-ok: sanitized
    widths.push(own?.[c - map.colCount(pos)] || null);
  }
  const others = widths.filter((w, c): w is number => c !== index && w !== null);
  if (others.length === 0 || others.length < map.width - 1) return;
  const mean = Math.round(others.reduce((a, b) => a + b, 0) / others.length);
  const width = Math.max(80, Math.min(240, mean));
  const done = new Set<number>();
  for (let r = 0; r < map.height; r++) {
    const pos = map.map[r * map.width + index];
    if (pos === undefined || done.has(pos)) continue;
    done.add(pos);
    const cell = table.nodeAt(pos);
    if (!cell) continue;
    const span = Number(cell.attrs["colspan"]) || 1;
    const own = cell.attrs["colwidth"] as readonly number[] | null; // as-ok: sanitized
    const next = own ? [...own] : new Array<number>(span).fill(0);
    next[index - map.colCount(pos)] = width;
    tr.setNodeMarkup(tableStart + pos, undefined, { ...cell.attrs, colwidth: next });
  }
}

/**
 * `addColumn` maps its positions through every step already in the transaction, so it only fits a fresh one. This hands
 * it the steps it makes itself.
 */
function addColumnAt(tr: Transaction, rect: TableRect, at: number): void {
  const start = tr.mapping.maps.length;
  const fresh = {
    mapping: { map: (pos: number) => tr.mapping.slice(start).map(pos) },
    insert: (pos: number, node: ProseNode) => tr.insert(pos, node),
    setNodeMarkup: (...args: Parameters<Transaction["setNodeMarkup"]>) => tr.setNodeMarkup(...args),
  };
  addColumn(fresh as unknown as Transaction, rect, at); // as-ok: the three members the helper uses
}

/** Add `count` rows or columns at `at` to the table at `tablePos` (headers stay first, neighbors give their look). */
export function insertLines(
  tr: Transaction,
  tablePos: number,
  axis: "row" | "column",
  at: number,
  count = 1,
): boolean {
  const first = wholeTable(tr.doc, tablePos);
  if (!first) return false;
  const headers = headerLines(first);
  for (let k = 0; k < count; k++) {
    const rect = wholeTable(tr.doc, tablePos);
    if (!rect) return false;
    if (axis === "column") addColumnAt(tr, rect, at);
    else insertRow(tr, rect, at);
    inherit(tr, tablePos, axis, at);
  }
  keepHeaders(tr, tablePos, headers);
  return true;
}
