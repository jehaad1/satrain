import { nodesAround, touchedRanges } from "../../internal/changed-ranges.ts";
import { MERGED } from "../../internal/transactions.ts";
import {
  type EditorState,
  Fragment,
  Plugin,
  type ProseNode,
  quiet,
  type Transaction,
} from "../../kernel/index.ts";
import { tableEditing } from "../../kernel/tables.ts";
import { fillerId, firstId, isFiller } from "../../sync/fillers.ts";
import { steadyCells } from "./steady-cells.ts";

/**
 * Makes a table whose rows do not fit together whole again: a cell that lies over another one gets smaller, one that
 * reaches out of the table is cut, and a row that is too short gets empty cells. Two editors that repair the same table
 * make the same one, cell by cell (`sync/fillers.ts`), so it does not matter how many do it at once. It runs before the
 * repair of the table engine, which then finds nothing to do.
 */
export function tableRepair(): Plugin {
  return new Plugin({
    appendTransaction(trs, before, state) {
      if (!trs.some((tr) => tr.docChanged)) return null;
      const { tr } = state;
      const isNew = trs.some((one) => one.getMeta(MERGED)) ? newFillers(before.doc) : () => false;
      for (const table of changedTables(trs, state)) {
        const pos = tr.mapping.map(table);
        const node = tr.doc.nodeAt(pos); // a table inside it may just have been repaired
        if (!node) continue;
        withoutSpare(tr, pos, node, isNew);
        repair(tr, pos);
      }
      return tr.docChanged ? tr : null;
    },
  });
}

/** Where the tables with a change in them are, inner ones first. What did not change is not looked into. */
function changedTables(trs: readonly Transaction[], { doc }: EditorState): readonly number[] {
  const ends = new Map<number, number>();
  for (const [from, to] of touchedRanges(trs))
    nodesAround(doc, from, to, (node, pos) => {
      if (node.type.spec["tableRole"] === "table") ends.set(pos, pos + node.nodeSize);
      return !node.isTextblock;
    });
  return [...ends].sort((x, y) => x[1] - y[1]).map(([pos]) => pos);
}

/** The editing of the table engine, which after every change looks for tables it may have to repair. */
export const quietTableEditing = (): Plugin => {
  steadyCells();
  return quiet(tableEditing(), (trs, _before, state) => changedTables(trs, state).length > 0);
};

interface Cell {
  readonly node: ProseNode;
  readonly column: number;
  readonly colspan: number;
  readonly rowspan: number;
}

/**
 * Lay the cells out as a browser does, each in the first free place, and note what does not fit. With a `width`, a cell
 * ends above a row that has enough cells of its own (somebody put that row in, or moved it there, while somebody else
 * merged the cells around it), and a wide one leaves room for those behind it.
 */
function layOut(
  table: ProseNode,
  width = Number.POSITIVE_INFINITY,
): { readonly rows: Cell[][]; readonly taken: boolean[][] } {
  const height = table.childCount;
  const own = table.children.map((row) => Math.min(width, ownWidth(row)));
  const taken: boolean[][] = Array.from({ length: height }, () => []);
  const free = (row: number, column: number): boolean => taken[row]?.[column] !== true;
  const rows = table.children.map((row, y) => {
    let x = 0;
    return row.children.map((node, i): Cell => {
      while (!free(y, x)) x++;
      const wanted = {
        colspan: Number(node.attrs["colspan"]),
        rowspan: Number(node.attrs["rowspan"]),
      };
      let colspan = 1;
      const behind = row.children.slice(i + 1).filter((cell) => !isFiller(cell)).length;
      const isRoom = (): boolean => used(taken[y]) + colspan + behind < width;
      while (colspan < wanted.colspan && free(y, x + colspan) && isRoom()) colspan++;
      let rowspan = 1;
      const fits = (at: number): boolean =>
        at < height &&
        used(taken[at]) + (own[at] ?? 0) + colspan <= width &&
        Array.from({ length: colspan }, (_, i) => free(at, x + i)).every(Boolean);
      while (rowspan < wanted.rowspan && fits(y + rowspan)) rowspan++;
      for (let h = 0; h < rowspan; h++)
        for (let i = 0; i < colspan; i++) (taken[y + h] ?? [])[x + i] = true;
      return { node, column: x, colspan, rowspan };
    });
  });
  return { rows, taken };
}

/** What the cells of a row take by themselves, without those that a repair made. */
const ownWidth = (row: ProseNode): number =>
  row.children.reduce((n, cell) => n + (isFiller(cell) ? 0 : Number(cell.attrs["colspan"])), 0);

/**
 * How many columns does a table have whose rows do not agree? As many as most of them, and no row loses a cell. Two
 * people who merge a row at once may leave two cells in it that are each as wide as the table, so what a cell asks for
 * does not count. When it is undecided the fewer: a row is too wide when a tall cell reaches into it that should have ended above.
 */
function widthOfMost(table: ProseNode, { rows, taken }: ReturnType<typeof layOut>): number {
  const widths = taken.map(
    (line, y) => used(line) - (rows[y]?.filter(({ node }) => isFiller(node)).length ?? 0),
  );
  const count = (width: number): number => widths.filter((one) => one === width).length;
  const [most = 1] = [...widths].sort((a, b) => count(b) - count(a) || a - b);
  const cells = table.children.map((row) => row.children.filter((cell) => !isFiller(cell)).length);
  return Math.max(1, most, ...cells);
}

const used = (line: readonly boolean[] | undefined): number => line?.filter(Boolean).length ?? 0;

const widthOf = (taken: readonly (readonly boolean[])[]): number =>
  Math.max(0, ...taken.map((line) => line.length));

/** Does every cell have the place it asks for, and is every place taken? */
const isWhole = ({ rows, taken }: ReturnType<typeof layOut>): boolean => {
  const width = widthOf(taken);
  const fits = rows.every((cells) =>
    cells.every(
      (c) => c.colspan === c.node.attrs["colspan"] && c.rowspan === c.node.attrs["rowspan"],
    ),
  );
  return fits && taken.every((line) => used(line) === width);
};

/** Was this cell made since the page was `doc`? */
function newFillers(doc: ProseNode): (cell: ProseNode) => boolean {
  let there: Set<string | null> | null = null;
  return (cell) => {
    if (!there) {
      const ids = new Set<string | null>();
      doc.descendants((node) => {
        if (node.isTextblock) ids.add(firstId(node));
        return !node.isTextblock;
      });
      there = ids;
    }
    return !there.has(firstId(cell));
  };
}

/**
 * Takes out the columns that only repairs have made. Two people who repair different tables, for one of them has not
 * seen the last change yet, fill different holes; together these cells were a column more, every other row got one too,
 * and with five people a table of three columns grew to eighty. In a table that is whole such a column stays when it was
 * there before (`isNew`): somebody may have deleted the row it was made for, and sees it.
 */
function withoutSpare(
  tr: Transaction,
  pos: number,
  table: ProseNode,
  isNew: (cell: ProseNode) => boolean,
): void {
  const laid = layOut(table);
  const width = widthOf(laid.taken);
  const columns = Array.from({ length: width }, () => ({ own: false, fillers: [] as ProseNode[] }));
  for (const cells of laid.rows)
    for (const { node, column, colspan } of cells)
      for (let x = column; x < column + colspan; x++) {
        const one = columns[x];
        if (!one) continue;
        if (isFiller(node)) one.fillers.push(node);
        else one.own = true;
      }
  const spare = new Set<number>();
  const whole = isWhole(laid);
  columns.forEach(({ own, fillers }, x) => {
    if (!own && (!whole || fillers.some(isNew))) spare.add(x);
  });
  if (spare.size === 0 || spare.size === width) return; // a table keeps its last column
  // From the end, so that the places before stay true.
  let end = pos + 1 + table.content.size;
  for (let y = table.childCount - 1; y >= 0; y--) {
    const cells = laid.rows[y] ?? [];
    let at = end - 1;
    for (let i = cells.length - 1; i >= 0; i--) {
      const { node, column } = cells[i] as Cell; // as-ok: within the row
      at -= node.nodeSize;
      if (spare.has(column)) tr.delete(at, at + node.nodeSize);
    }
    end -= table.child(y).nodeSize;
  }
}

/** One repair can make room for another one: a cell moves when one before it goes. */
const PASSES = 4;

function repair(tr: Transaction, pos: number): void {
  for (let i = 0; i < PASSES; i++) {
    const table = tr.doc.nodeAt(pos);
    if (!table || table.type.spec["tableRole"] !== "table" || !repairOnce(tr, pos, table)) return;
  }
}

/**
 * As wide as the widest row of cells that people made. A cell that a repair made never counts: two editors fill different
 * holes when one of them has not seen the last change yet, and if the sum of their cells were the width, every other row
 * would be filled up to it, by everybody again, and the table would grow without an end.
 */
function repairOnce(tr: Transaction, pos: number, table: ProseNode): boolean {
  const found = layOut(table);
  if (widthOf(found.taken) === 0 || isWhole(found)) return false; // (without cells: the engine takes the table away)
  const { rows, taken } = layOut(table, widthOfMost(table, found));
  const fillers = rows.map((cells) => cells.filter(({ node }) => isFiller(node)));
  const width = Math.max(1, ...taken.map((line, y) => used(line) - (fillers[y]?.length ?? 0)));
  // From the last row to the first, so that the places before stay true. Only the cells that differ are touched.
  let end = pos + 1 + table.content.size;
  for (let y = table.childCount - 1; y >= 0; y--) {
    const row = table.child(y);
    const more = width - used(taken[y]);
    // The last ones go first: what stands before them stays in its column.
    const goes = new Set(more < 0 ? fillers[y]?.slice(more) : []);
    if (more > 0) tr.insert(end - 1, newCells(table, row, more));
    let at = end - 1;
    for (const cell of (rows[y] ?? []).toReversed()) {
      at -= cell.node.nodeSize;
      if (goes.has(cell)) tr.delete(at, at + cell.node.nodeSize);
      else resize(tr, at, cell);
    }
    end -= row.nodeSize;
  }
  return true;
}

/** Empty cells for the end of a row. They go by how many of them the row has, so that two editors make the same ones. */
function newCells(table: ProseNode, row: ProseNode, count: number): ProseNode[] {
  const type = row.firstChild?.type ?? table.type.schema.nodes["tableCell"];
  const ids = new Set(row.children.map(firstId));
  const out: ProseNode[] = [];
  for (let n = 0; out.length < count; n++) {
    const id = fillerId(table, row, n);
    if (ids.has(id)) continue;
    const cell = type?.createAndFill();
    const line = cell?.firstChild;
    if (!cell || !line) break;
    out.push(cell.copy(Fragment.from(line.type.create({ ...line.attrs, id }))));
  }
  return out;
}

/** A cell that asks for more room than there is. What is written in it, and the caret in it, stays untouched. */
function resize(tr: Transaction, at: number, { node, colspan, rowspan }: Cell): void {
  const { attrs } = node;
  if (attrs["colspan"] === colspan && attrs["rowspan"] === rowspan) return;
  const widths: unknown = attrs["colwidth"];
  const colwidth = Array.isArray(widths) ? widths.slice(0, colspan) : null;
  for (const [key, value] of Object.entries({ colspan, rowspan, colwidth }))
    tr.setNodeAttribute(at, key, value);
}
