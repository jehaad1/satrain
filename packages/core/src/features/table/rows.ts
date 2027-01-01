import type { ProseNode, Transaction } from "../../kernel/index.ts";
import type { TableRect } from "../../kernel/tables.ts";

// The library's own `addRow` and `removeRow` lose count behind a merged cell that is more than one column wide: a new
// row came out too short, and a cell in the last columns that begins in the removed row went with its words.

const isHeader = (cell: ProseNode | null): boolean =>
  cell?.type.spec["tableRole"] === "header_cell";

/** Where a row begins, from the start of the table's content. */
function startOf(table: ProseNode, row: number): number {
  let at = 0;
  for (let i = 0; i < row; i++) at += table.child(i).nodeSize;
  return at;
}

/** Add an empty row at `row`. Merged cells that reach over this place become one row taller. */
export function insertRow(
  tr: Transaction,
  { map, table, tableStart }: TableRect,
  row: number,
): void {
  const { width, height } = map;
  const cellAt = (y: number, x: number): number => map.map[y * width + x] ?? -1;
  const headers = (y: number): boolean => {
    for (let x = 0; x < width; x++) if (!isHeader(table.nodeAt(cellAt(y, x)))) return false;
    return true;
  };
  // A new cell is of the kind of the one above it, but a second row of headers is never made.
  const above = Math.max(0, row - 1);
  const model = !headers(above) ? above : row > 0 && row < height ? row : -1;
  const cells: ProseNode[] = [];
  for (let x = 0; x < width; ) {
    const pos = cellAt(row, x);
    const cell = row > 0 && row < height && pos === cellAt(row - 1, x) ? table.nodeAt(pos) : null;
    if (cell) {
      const { attrs } = cell;
      tr.setNodeMarkup(tableStart + pos, null, { ...attrs, rowspan: Number(attrs["rowspan"]) + 1 });
      x += Number(attrs["colspan"]) || 1;
      continue;
    }
    const like = model < 0 ? null : table.nodeAt(cellAt(model, x));
    const fresh = (like?.type ?? table.type.schema.nodes["tableCell"])?.createAndFill();
    if (fresh) cells.push(fresh);
    x++;
  }
  const line = table.type.schema.nodes["tableRow"]?.create(null, cells);
  if (line) tr.insert(tableStart + startOf(table, row), line);
}

/** Remove a row. A merged cell that also stands in other rows stays there, with what is written in it. */
export function dropRow(tr: Transaction, { map, table, tableStart }: TableRect, row: number): void {
  const { width, height } = map;
  const cellAt = (y: number, x: number): number => map.map[y * width + x] ?? -1;
  const begin = tr.mapping.maps.length;
  const now = (pos: number): number => tr.mapping.slice(begin).map(tableStart + pos);
  const from = startOf(table, row);
  tr.delete(tableStart + from, tableStart + from + table.child(row).nodeSize);
  for (let x = 0; x < width; ) {
    const pos = cellAt(row, x);
    const cell = table.nodeAt(pos);
    if (!cell) return;
    const { attrs } = cell;
    const shorter = { ...attrs, rowspan: Number(attrs["rowspan"]) - 1 };
    if (row > 0 && pos === cellAt(row - 1, x)) tr.setNodeMarkup(now(pos), null, shorter);
    else if (row + 1 < height && pos === cellAt(row + 1, x))
      tr.insert(
        now(map.positionAt(row + 1, x, table)),
        cell.type.create(shorter, cell.content, cell.marks),
      );
    x += Number(attrs["colspan"]) || 1;
  }
}
