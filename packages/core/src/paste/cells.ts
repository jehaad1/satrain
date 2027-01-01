import {
  EditorState,
  Fragment,
  type ProseNode,
  Selection,
  type Slice,
  type Transaction,
} from "../kernel/index.ts";
import {
  CellSelection,
  clipCells,
  insertCells,
  isInTable,
  pastedCells,
  selectedRect,
  TableMap,
} from "../kernel/tables.ts";
import { forCell } from "./place.ts";

type Cells = NonNullable<ReturnType<typeof pastedCells>>;

/** Anything else that is pasted on selected cells: one cell with it, for each of them. */
function asCell(state: EditorState, slice: Slice): Cells | null {
  const cell = state.schema.nodes["tableCell"]?.createAndFill();
  const line = state.schema.nodes["paragraph"];
  if (!cell || !line || slice.content.size === 0) return null;
  const inline = slice.content.firstChild?.isInline === true;
  const nodes = inline ? [line.create(null, slice.content)] : [...slice.content.content];
  const filled = cell.type.createAndFill(null, Fragment.from(forCell(cell, nodes)));
  return filled && { width: 1, height: 1, rows: [Fragment.from(filled)] };
}

/** One cell (or words) for each of the selected ones: they are filled as they are, merged ones stay merged. */
function fillEach(
  state: EditorState,
  selection: CellSelection,
  one: ProseNode,
  looks: boolean,
): Transaction {
  const { tr } = state;
  const chosen: { cell: ProseNode; pos: number }[] = [];
  selection.forEachCell((cell, pos) => void chosen.push({ cell, pos }));
  // The last first: no place moves before its turn.
  for (const { cell, pos } of chosen.sort((a, b) => b.pos - a.pos)) {
    tr.replaceWith(pos + 1, pos + cell.nodeSize - 1, one.content);
    const { colspan, rowspan, colwidth } = cell.attrs;
    if (looks) tr.setNodeMarkup(pos, undefined, { ...one.attrs, colspan, rowspan, colwidth });
  }
  const at = (pos: number): number => tr.mapping.map(pos, -1);
  return tr.setSelection(
    CellSelection.create(tr.doc, at(selection.$anchorCell.pos), at(selection.$headCell.pos)),
  );
}

/**
 * Cut every merged cell that a paste into `rect` begins or ends in the middle of, across its height. The library does it
 * too, but inserts the lower half at a place counted from the table and not from the page: in a table that is not the
 * first thing of a page, its cell stood in another block or the paste failed.
 */
function cutMerged(
  state: EditorState,
  start: number,
  rect: { left: number; right: number; top: number; bottom: number },
): Transaction {
  const { tr } = state;
  for (const line of [rect.top, rect.bottom]) {
    let left = rect.left;
    for (;;) {
      const table = tr.doc.nodeAt(start - 1);
      if (!table) return tr;
      const map = TableMap.get(table);
      if (line === 0 || line >= map.height || left >= Math.min(rect.right, map.width)) break;
      const pos = map.map[line * map.width + left] ?? 0;
      const cell = table.nodeAt(pos);
      const box = map.findCell(pos);
      left = box.right;
      if (!cell || box.top >= line) continue;
      const lower = { ...cell.attrs, id: null, rowspan: box.bottom - line };
      const half = cell.type.createAndFill(lower);
      const at = map.positionAt(line, box.left, table);
      if (half) tr.insert(start + at, half);
      tr.setNodeMarkup(start + pos, null, { ...cell.attrs, rowspan: line - box.top });
    }
  }
  return tr;
}

/**
 * A table (or some of its cells) pasted with the caret in a table: the cells are filled from there, as in a spreadsheet,
 * and the table grows when it is too small. With several cells selected exactly those are filled, by repeating what was
 * copied or with the part that fits, words too. `null`:
 * this is not a paste of cells into a table (EC-PST-25); one copied cell at a caret is its words, which go in there.
 */
export function pasteCells(state: EditorState, slice: Slice): Transaction | null {
  if (!isInTable(state)) return null;
  const rect = selectedRect(state);
  const { selection } = state;
  const chosen = selection instanceof CellSelection; // one cell of its own, or several
  const several = chosen && selection.$anchorCell.pos !== selection.$headCell.pos;
  const isTable = slice.content.firstChild?.type.spec["tableRole"] !== undefined;
  const copied = isTable ? pastedCells(slice) : chosen ? asCell(state, slice) : null;
  if (!copied) return null;
  if (!chosen && copied.width === 1 && copied.height === 1) return null;
  const one = copied.rows[0]?.firstChild;
  if (chosen && one && copied.width === 1 && copied.height === 1)
    return fillEach(state, selection, one, isTable);
  const width = several ? rect.right - rect.left : copied.width;
  const height = several ? rect.bottom - rect.top : copied.height;
  const { rows } = clipCells(copied, width, height);
  /** A copied header cell is a plain one in the middle of the table; widths belong to the columns that are there. */
  const adapted = rows.map((row, y) => {
    const cells: ProseNode[] = [];
    let x = 0;
    row.forEach((cell) => {
      const col = rect.left + x;
      const line = rect.top + y;
      const there =
        col < rect.map.width && line < rect.map.height
          ? rect.table.nodeAt(rect.map.map[line * rect.map.width + col] ?? 0)
          : null;
      const type = there?.type ?? state.schema.nodes["tableCell"] ?? cell.type;
      const same = there?.attrs["colspan"] === cell.attrs["colspan"];
      const colwidth = same ? (there?.attrs["colwidth"] ?? null) : null;
      cells.push(type.create({ ...cell.attrs, colwidth }, cell.content, cell.marks));
      x += Number(cell.attrs["colspan"] ?? 1);
    });
    return Fragment.from(cells);
  });
  const { tableStart, left, top } = rect;
  const tr = cutMerged(state, tableStart, { left, top, right: left + width, bottom: top + height });
  const cut = EditorState.create({ doc: tr.doc });
  insertCells(
    cut,
    (filled) => {
      for (const step of filled.steps) tr.step(step);
      tr.setSelection(Selection.fromJSON(tr.doc, filled.selection.toJSON()));
    },
    tableStart,
    rect,
    { width, height, rows: adapted },
  );
  return tr;
}
