import {
  type CommandProps,
  EditorState,
  type ProseNode,
  Selection,
  TextSelection,
  type Transaction,
} from "../../kernel/index.ts";
import {
  CellSelection,
  cellAround,
  deleteTable,
  isInTable,
  moveTableColumn,
  moveTableRow,
  removeColumn,
  selectedRect,
  type TableRect,
} from "../../kernel/tables.ts";
import { headerLines, insertLines, keepHeaders, wholeTable } from "./lines.ts";
import { dropRow } from "./rows.ts";
import { sortTableCommand } from "./sort-command.ts";

/** Which way a line of cells runs. */
export type TableAxis = "row" | "column";

/** Arguments naming one line of a table (the table is found by position, so the selection may be anywhere). */
export interface TableLine {
  readonly tablePos: number;
  readonly axis: TableAxis;
  readonly index: number;
  /** How many lines from `index` on (default 1). */
  readonly count?: number;
}

const size = (rect: TableRect, axis: TableAxis): number =>
  axis === "row" ? rect.map.height : rect.map.width;

/** Is every cell of the line free of text and media (an empty line is the only kind a shrinking drag may remove)? */
function lineIsEmpty(rect: TableRect, axis: TableAxis, index: number): boolean {
  const { map, table } = rect;
  const count = axis === "row" ? map.width : map.height;
  for (let k = 0; k < count; k++) {
    const at = map.map[axis === "row" ? index * map.width + k : k * map.width + index];
    const cell = at === undefined ? null : table.nodeAt(at);
    if (!cell) continue;
    if (Number(cell.attrs["colspan"]) > 1 || Number(cell.attrs["rowspan"]) > 1) return false;
    if (
      cell.textContent !== "" ||
      cell.childCount > 1 ||
      cell.firstChild?.type.name !== "paragraph"
    )
      return false;
  }
  return true;
}

/** Where line `index` is after line `from` went to `to`. */
const lineAfter = (index: number, from: number, to: number): number => {
  if (index === from) return to;
  if (from < to) return index > from && index <= to ? index - 1 : index;
  return index >= to && index < from ? index + 1 : index;
};

/** One line going from one place to another. */
interface Move {
  readonly index: number;
  readonly to: number;
}

/** The selection of whole lines, `null` when the table has no such lines. */
function linesOf(
  doc: ProseNode,
  { map, tableStart }: TableRect,
  { axis, index, count = 1 }: TableLine,
): CellSelection | null {
  const last = index + count - 1;
  if (index < 0 || count < 1 || last >= (axis === "row" ? map.height : map.width)) return null;
  const at = (row: number, column: number) =>
    doc.resolve(tableStart + (map.map[row * map.width + column] ?? 0));
  return axis === "row"
    ? new CellSelection(at(index, 0), at(last, map.width - 1))
    : new CellSelection(at(0, index), at(map.height - 1, last));
}

/** The steps that move one line of the table in `doc`; `null` when merged cells do not let it go. */
function moveOne(doc: ProseNode, line: TableLine & Move): Transaction | null {
  const rect = wholeTable(doc, line.tablePos);
  const cells = rect && linesOf(doc, rect, line);
  if (!cells) return null;
  // prosemirror-tables moves "the selected line": select it, on a state of our own.
  const staged = EditorState.create({ doc, selection: cells });
  const move = line.axis === "row" ? moveTableRow : moveTableColumn;
  let moved = null as Transaction | null;
  const ok = move({ from: line.index, to: line.to, select: false, pos: rect.tableStart })(
    staged,
    (tr) => {
      moved = tr;
    },
  );
  return ok ? moved : null;
}

/** Remembers a selection inside a table by cell, and puts it back after a line moved; `null` when it is elsewhere. */
function placeIn(
  before: TableRect,
  selection: Selection,
):
  | ((tr: Transaction, now: TableRect, axis: TableAxis, moves: readonly Move[]) => Selection)
  | null {
  const start = before.tableStart;
  const end = start + before.table.content.size;
  if (selection.from < start || selection.to > end) return null;
  const find = (pos: number): { row: number; column: number; offset: number } | null => {
    const $pos = selection.$from.doc.resolve(pos);
    const cell = selection instanceof CellSelection ? $pos : cellAround($pos);
    if (!cell) return null;
    const at = before.map.findCell(cell.pos - start);
    return { row: at.top, column: at.left, offset: pos - cell.pos };
  };
  const cells = selection instanceof CellSelection;
  const a = find(cells ? selection.$anchorCell.pos : selection.anchor);
  const h = find(cells ? selection.$headCell.pos : selection.head);
  if (!a || !h) return null;
  return (tr, now, axis, moves) => {
    const after = (line: number): number =>
      moves.reduce((at, move) => lineAfter(at, move.index, move.to), line);
    const at = (p: NonNullable<typeof a>): number => {
      const row = axis === "row" ? after(p.row) : p.row;
      const column = axis === "column" ? after(p.column) : p.column;
      return now.tableStart + (now.map.map[row * now.map.width + column] ?? 0) + p.offset;
    };
    const $a = tr.doc.resolve(at(a));
    const $h = tr.doc.resolve(at(h));
    return cells ? new CellSelection($a, $h) : TextSelection.between($a, $h);
  };
}

/** The rows (columns) the selection touches, and how many of them are meant: all when they are selected whole. */
function touched(state: EditorState, axis: TableAxis) {
  if (!isInTable(state)) return null;
  const { selection } = state;
  const rect = selectedRect(state);
  const row = axis === "row";
  const [from, to] = row ? [rect.top, rect.bottom] : [rect.left, rect.right];
  const whole =
    selection instanceof CellSelection &&
    (row ? selection.isRowSelection() : selection.isColSelection());
  return { rect, from, to, count: whole ? to - from : 1, tablePos: rect.tableStart - 1 };
}

/** Does a merged cell reach across the line's borders? */
function lineSpans(rect: TableRect, axis: TableAxis, index: number): boolean {
  const { map, table } = rect;
  const count = axis === "row" ? map.width : map.height;
  for (let k = 0; k < count; k++) {
    const at = map.map[axis === "row" ? index * map.width + k : k * map.width + index];
    const cell = at === undefined ? null : table.nodeAt(at);
    if (cell && (Number(cell.attrs["colspan"]) > 1 || Number(cell.attrs["rowspan"]) > 1))
      return true;
  }
  return false;
}

/**
 * Commands that act on a whole row or column by index, so grips, edge handles and the keyboard share one code path.
 * Each is exactly one transaction (one undo step) and returns `false` instead of throwing for a bad index.
 *
 * - `selectTableLine`: a `CellSelection` over the line (what the grips click does);
 * - `moveTableLine`: reorder a line (prosemirror-tables handles spans, widths and headers);
 * - `insertTableLines`: add `count` lines at `at` in one step (`caret`: put the caret in the first new cell);
 * - `trimTableLines`: remove up to `count` EMPTY trailing lines (dragging an edge handle back).
 */
export function tableStructureCommands(): Record<string, unknown> {
  /** Move the line the selection is in one step (the keyboard form of dragging a grip). */
  const step =
    (axis: TableAxis, delta: -1 | 1) =>
    () =>
    (props: CommandProps): boolean => {
      const at = touched(props.state, axis);
      if (!at) return false;
      const { from, count, tablePos } = at;
      return (
        props.commands as unknown as {
          moveTableLine: (a: TableLine & { to: number }) => boolean;
        }
      ).moveTableLine({
        tablePos,
        axis,
        index: from,
        count,
        to: delta < 0 ? from - 1 : from + count,
      });
    };
  /** Lines next to the selection, one for each selected one (three rows selected: three rows are added). */
  const add =
    (axis: TableAxis, after: boolean) =>
    () =>
    (props: CommandProps): boolean => {
      const at = touched(props.state, axis);
      if (!at) return false;
      if (!props.dispatch) return true;
      const { from, to, count, tablePos } = at;
      if (!insertLines(props.tr, tablePos, axis, after ? to : from, count)) return false;
      props.dispatch(props.tr);
      return true;
    };
  /** Remove every line the selection touches; without any left the table goes too (EC-TBL-04). */
  const remove =
    (axis: TableAxis) =>
    () =>
    (props: CommandProps): boolean => {
      const at = touched(props.state, axis);
      if (!at) return false;
      const { rect, from, to, tablePos } = at;
      if (to - from >= size(rect, axis)) return deleteTable(props.state, props.dispatch);
      if (!props.dispatch) return true;
      const tr = props.tr;
      const headers = headerLines(rect);
      for (let line = to - 1; line >= from; line--) {
        const now = wholeTable(tr.doc, tablePos);
        if (!now) return false;
        if (axis === "row") dropRow(tr, now, line);
        else removeColumn(tr, now, line);
      }
      keepHeaders(tr, tablePos, headers);
      // The caret goes to the line that took the place of the first removed one (the last line when it was the end).
      const left = wholeTable(tr.doc, tablePos);
      if (left) {
        const line = Math.min(from, size(left, axis) - 1);
        const [r, c] = axis === "row" ? [line, rect.left] : [rect.top, line];
        const pos = left.map.map[r * left.map.width + Math.min(c, left.map.width - 1)] ?? 0;
        tr.setSelection(Selection.near(tr.doc.resolve(left.tableStart + pos + 1), 1));
      }
      props.dispatch(tr);
      return true;
    };
  return {
    moveRowUp: step("row", -1),
    moveRowDown: step("row", 1),
    moveColumnBefore: step("column", -1),
    moveColumnAfter: step("column", 1),
    selectTableLine: (line: TableLine) => (props: CommandProps) => {
      const rect = wholeTable(props.state.doc, line.tablePos);
      const cells = rect && linesOf(props.state.doc, rect, line);
      if (!cells) return false;
      props.dispatch?.(props.tr.setSelection(cells));
      return true;
    },
    moveTableLine: (args: TableLine & { to: number }) => (props: CommandProps) => {
      const rect = wholeTable(props.state.doc, args.tablePos);
      const { axis, index, to, count = 1 } = args;
      if (!rect || !linesOf(props.state.doc, rect, args) || to < 0 || to >= size(rect, axis))
        return false;
      if (to >= index && to < index + count) return true;
      // Up: each line in turn goes to its place. Down: the first one goes to the end, until all have gone.
      const moves = Array.from({ length: count }, (_, k) =>
        to < index ? { index: index + k, to: to + k } : { index, to },
      );
      const tr = props.dispatch ? props.tr : props.state.tr;
      const keep = placeIn(rect, props.state.selection);
      for (const move of moves) {
        const one = moveOne(tr.doc, { tablePos: args.tablePos, axis, ...move });
        if (!one) return false;
        for (const step of one.steps) tr.step(step);
      }
      const now = keep && wholeTable(tr.doc, args.tablePos);
      // What was selected in the table goes with its cells: the caret stays in the word it was in.
      if (keep && now) tr.setSelection(keep(tr, now, axis, moves));
      return true;
    },
    insertTableLines:
      (args: { tablePos: number; axis: TableAxis; at: number; count: number; caret?: boolean }) =>
      (props: CommandProps) => {
        const first = wholeTable(props.state.doc, args.tablePos);
        const count = Math.min(Math.max(1, Math.floor(args.count)), 50);
        if (!first || args.at < 0 || args.at > size(first, args.axis)) return false;
        if (!props.dispatch) return true;
        if (!insertLines(props.tr, args.tablePos, args.axis, args.at, count)) return false;
        const now = args.caret ? wholeTable(props.tr.doc, args.tablePos) : null;
        const cell = now?.map.map[args.axis === "row" ? args.at * now.map.width : args.at];
        if (now && cell !== undefined)
          props.tr
            .setSelection(Selection.near(props.tr.doc.resolve(now.tableStart + cell + 1), 1))
            .scrollIntoView();
        props.dispatch(props.tr);
        return true;
      },
    addRowBefore: add("row", false),
    addRowAfter: add("row", true),
    addColumnBefore: add("column", false),
    addColumnAfter: add("column", true),
    deleteRow: remove("row"),
    deleteColumn: remove("column"),
    duplicateTableLine: (line: TableLine) => (props: CommandProps) => {
      const { tablePos, axis, index, count = 1 } = line;
      const rect = wholeTable(props.state.doc, tablePos);
      if (!rect || !linesOf(props.state.doc, rect, line)) return false;
      for (let i = index; i < index + count; i++) if (lineSpans(rect, axis, i)) return false; // half a merged cell has no copy
      if (!props.dispatch) return true;
      const tr = props.tr;
      if (!insertLines(tr, tablePos, axis, index + count, count)) return false;
      const after = wholeTable(tr.doc, tablePos);
      if (!after) return false;
      const { map, table, tableStart } = after;
      const cell = (i: number, k: number): number =>
        map.map[axis === "row" ? i * map.width + k : k * map.width + i] ?? -1;
      const across = axis === "row" ? map.width : map.height;
      const pairs = Array.from({ length: count * across }, (_, n) => {
        const k = n % across;
        const i = index + Math.floor(n / across);
        return { from: cell(i, k), to: cell(i + count, k) };
      });
      // Last cell first: filling one moves everything behind it.
      for (const pair of pairs.sort((a, b) => b.to - a.to)) {
        const from = table.nodeAt(pair.from);
        const to = table.nodeAt(pair.to);
        if (!from || !to) return false;
        const start = tableStart + pair.to;
        tr.replaceWith(start + 1, start + to.nodeSize - 1, from.content);
        tr.setNodeMarkup(start, undefined, from.attrs);
      }
      props.dispatch(tr);
      return true;
    },
    clearTableCells: () => (props: CommandProps) => {
      const { selection, schema } = props.state;
      if (!isInTable(props.state)) return false;
      const empty = schema.nodes["paragraph"]?.createAndFill();
      if (!empty) return false;
      if (!props.dispatch) return true;
      const tr = props.tr;
      const clear = (
        cell: { nodeSize: number; childCount: number; firstChild: unknown },
        pos: number,
      ): void => {
        if (cell.childCount === 1 && empty.eq(cell.firstChild as typeof empty)) return; // as-ok: a node of this schema
        tr.replaceWith(tr.mapping.map(pos + 1), tr.mapping.map(pos + cell.nodeSize - 1), empty);
      };
      if (selection instanceof CellSelection) {
        const { $anchorCell, $headCell } = selection;
        selection.forEachCell(clear);
        // The same cells stay selected, so the next choice (a color, typing) is about them too.
        const at = (pos: number) => tr.doc.resolve(tr.mapping.map(pos, -1));
        tr.setSelection(new CellSelection(at($anchorCell.pos), at($headCell.pos)));
      } else {
        const rect = selectedRect(props.state);
        const pos = rect.tableStart + (rect.map.map[rect.top * rect.map.width + rect.left] ?? 0);
        const cell = props.state.doc.nodeAt(pos);
        if (!cell) return false;
        clear(cell, pos);
        tr.setSelection(Selection.near(tr.doc.resolve(pos + 1), 1));
      }
      props.dispatch(tr);
      return true;
    },
    sortTable: sortTableCommand,
    trimTableLines:
      (args: { tablePos: number; axis: TableAxis; count: number }) => (props: CommandProps) => {
        const first = wholeTable(props.state.doc, args.tablePos);
        if (!first) return false;
        // Count the empty lines at the end, never taking the last remaining line.
        let removable = 0;
        const total = size(first, args.axis);
        while (
          removable < args.count &&
          removable < total - 1 &&
          lineIsEmpty(first, args.axis, total - 1 - removable)
        )
          removable++;
        if (removable === 0) return false;
        if (!props.dispatch) return true;
        const tr = props.tr;
        // Last line first, on the table as it is now (see insertTableLines).
        for (let k = 0; k < removable; k++) {
          const rect = wholeTable(tr.doc, args.tablePos);
          if (!rect) return false;
          const last = size(rect, args.axis) - 1;
          if (args.axis === "row") dropRow(tr, rect, last);
          else removeColumn(tr, rect, last);
        }
        props.dispatch(tr);
        return true;
      },
  };
}
