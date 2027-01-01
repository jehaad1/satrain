import { detectDir } from "../i18n/direction.ts";
import { Fragment, type ProseNode, Slice } from "../kernel/index.ts";
import { toNumber } from "../sorting/keys.ts";

/** Columns whose every filled cell under the headings is a number, in a plain grid nobody aligned; `null` for others. */
function numberColumns(table: ProseNode): ReadonlySet<number> | null {
  const filled = new Map<number, boolean>();
  let plain = true;
  table.forEach((row) => {
    if (row.childCount !== table.firstChild?.childCount) plain = false;
    row.forEach((cell, _at, i) => {
      const { colspan, rowspan, align } = cell.attrs;
      if ((colspan ?? 1) !== 1 || (rowspan ?? 1) !== 1) plain = false;
      const text = cell.textContent.trim();
      if (align) filled.set(i, false);
      else if (text !== "" && cell.type.name !== "tableHeader")
        filled.set(i, filled.get(i) !== false && toNumber(text) !== null);
    });
  });
  const columns = new Set([...filled].flatMap(([i, numbers]) => (numbers ? [i] : [])));
  return plain && columns.size > 0 ? columns : null;
}

/** Without header cells (a sheet, TSV) a first row of words over numbers is a heading: it does not make them words. */
function withoutHeading(table: ProseNode): ProseNode {
  const first = table.firstChild;
  if (!first || table.childCount < 2 || first.firstChild?.type.name === "tableHeader") return table;
  let words = true;
  first.forEach((cell) => {
    if (toNumber(cell.textContent) !== null) words = false;
  });
  return words ? table.copy(table.content.cut(first.nodeSize)) : table;
}

function alignTable(table: ProseNode): ProseNode {
  const columns = numberColumns(withoutHeading(table));
  if (!columns) return table;
  // The attribute is a side of the page, so the end of a line is found from the way the table reads.
  const align = detectDir(table.textContent) === "rtl" ? "left" : "right";
  const rows: ProseNode[] = [];
  table.forEach((row) => {
    const cells: ProseNode[] = [];
    row.forEach((cell, _at, i) => {
      const set = columns.has(i) && !cell.attrs["align"];
      cells.push(set ? cell.type.create({ ...cell.attrs, align }, cell.content, cell.marks) : cell);
    });
    rows.push(row.copy(Fragment.from(cells)));
  });
  return table.copy(Fragment.from(rows));
}

/** Numbers stand under each other: columns of numbers in a pasted table that says nothing itself line up at the end. */
export function alignNumberColumns(slice: Slice): Slice {
  let found = false;
  const walk = (nodes: Fragment): Fragment => {
    const out: ProseNode[] = [];
    nodes.forEach((node) => {
      if (node.type.name !== "table") {
        out.push(node.isTextblock || node.isLeaf ? node : node.copy(walk(node.content)));
        return;
      }
      const next = alignTable(node);
      if (next !== node) found = true;
      out.push(next);
    });
    return Fragment.from(out);
  };
  const content = walk(slice.content);
  return found ? new Slice(content, slice.openStart, slice.openEnd) : slice;
}
