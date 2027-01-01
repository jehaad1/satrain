import type { Axis } from "./line-menu.ts";

/** The parts of a document node this reads. */
interface Node {
  readonly childCount: number;
  readonly textContent: string;
  readonly attrs: Readonly<Record<string, unknown>>;
  readonly type: { readonly name: string };
  child(index: number): Node;
}

/** Nothing in it, and not merged with another one. */
const isBlank = (cell: Node): boolean =>
  cell.textContent === "" &&
  cell.childCount === 1 &&
  cell.child(0).type.name === "paragraph" &&
  cell.child(0).childCount === 0 &&
  !(Number(cell.attrs["colspan"]) > 1) &&
  !(Number(cell.attrs["rowspan"]) > 1);

/**
 * How many lines at the end of a table are empty: what dragging a "+" bar back may take away. The first line never
 * counts, a table keeps at least one.
 */
export function spareLines(table: Node | null | undefined, axis: Axis): number {
  if (!table || table.childCount === 0) return 0;
  const rows = Array.from({ length: table.childCount }, (_, i) => table.child(i));
  const cells = (row: Node): Node[] =>
    Array.from({ length: row.childCount }, (_, i) => row.child(i));
  let count = 0;
  if (axis === "row") {
    while (count < rows.length - 1 && cells(rows[rows.length - 1 - count] as Node).every(isBlank))
      // as-ok: in range
      count++;
    return count;
  }
  const grid = rows.map(cells);
  const width = grid[0]?.length ?? 0;
  while (
    count < width - 1 &&
    grid.every((row) => row.length === width && isBlank(row[width - 1 - count] as Node)) // as-ok: in range
  )
    count++;
  return count;
}
