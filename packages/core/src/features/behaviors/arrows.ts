import { inFirefox } from "../../internal/firefox.ts";
import {
  BlockRangeSelection,
  type EditorState,
  type EditorView,
  type ProseCommand,
  type ResolvedPos,
  Selection,
  TextSelection,
  type Transaction,
} from "../../kernel/index.ts";
import type { CellSelection } from "../../kernel/tables.ts";
import { isToggleOpen } from "../toggle/state.ts";

/** A key that grows or shrinks what is selected, with Shift. */
export type ArrowKey = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";
type Way = -1 | 1;

/** What the table feature hands over on its node, so that editors without tables do not carry the table engine. */
export interface CellTools {
  readonly CellSelection: typeof CellSelection;
  readonly nextCell: (
    $cell: ResolvedPos,
    axis: "horiz" | "vert",
    dir: number,
  ) => ResolvedPos | null;
}

/**
 * The way a key goes: Up and Down as they say, the others the way the line reads, or the table around `cell`. Firefox
 * selects words in their order, so there the right key goes on in every line.
 */
function wayOf(view: EditorView, key: ArrowKey, cell?: number): Way {
  if (key === "ArrowUp" || key === "ArrowDown") return key === "ArrowDown" ? 1 : -1;
  const at = view.domAtPos(cell === undefined ? view.state.selection.head : cell + 1).node;
  const line = at instanceof Element ? at : at.parentElement;
  const el = cell === undefined ? line : line?.closest("table");
  if (el && cell === undefined && inFirefox(el)) return key === "ArrowRight" ? 1 : -1;
  const rtl = !!el && el.ownerDocument.defaultView?.getComputedStyle(el).direction === "rtl";
  return (key === "ArrowRight") !== rtl ? 1 : -1;
}

/** One block more, or one less, at the moving end of a selection of whole blocks. */
function byBlock(state: EditorState, sel: BlockRangeSelection, dir: Way): Transaction {
  const { doc } = state;
  const single = sel.blocks.length === 1;
  const up = single ? dir < 0 : sel.head < sel.anchor;
  const $edge = doc.resolve(up ? sel.from : sel.to);
  const step = (dir < 0 ? $edge.nodeBefore : $edge.nodeAfter)?.nodeSize;
  if (!step) return state.tr;
  const from = up ? sel.from + dir * step : sel.from;
  const to = up ? sel.to : sel.to + dir * step;
  const last = to - (doc.resolve(to).nodeBefore?.nodeSize ?? 0);
  return state.tr.setSelection(BlockRangeSelection.ofBlocks(doc, from, last, up));
}

/** The outermost table around `$pos` that does not hold `anchor`. */
function tableWithout(
  $pos: ResolvedPos,
  anchor: number,
): { readonly from: number; readonly to: number } | null {
  for (let d = 1; d <= $pos.depth; d++) {
    const box = { from: $pos.before(d), to: $pos.after(d) };
    if ($pos.node(d).type.name === "table" && (anchor < box.from || anchor > box.to)) return box;
  }
  return null;
}

/** The next place for a caret from `pos` on that a person can see: not in a closed toggle, nor in a picture's caption. */
function nextText(state: EditorState, pos: number, dir: Way): number | null {
  for (let at = pos; ; ) {
    const $at = Selection.findFrom(state.doc.resolve(at), dir, true)?.$head;
    if (!$at) return null;
    let hidden = $at.parent.type.spec.isolating ? $at.depth : 0;
    for (let d = $at.depth; d > 1; d--)
      if ($at.node(d).type.name === "toggleContent" && !isToggleOpen(state, $at.node(d - 1)))
        hidden = d;
    if (!hidden) return $at.pos;
    at = dir > 0 ? $at.after(hidden) : $at.before(hidden);
  }
}

/** The words of a table seen from one side: its first line, or its last. */
const edgeOf = (state: EditorState, box: { from: number; to: number }, dir: Way): number | null =>
  nextText(state, dir > 0 ? box.to : box.from, dir > 0 ? -1 : 1);

/** Whether the moving end is at the edge of its line, so that a key leads out of it. */
function leavesLine(view: EditorView, key: ArrowKey, dir: Way): boolean {
  if (key === "ArrowUp") return view.endOfTextblock("up");
  if (key === "ArrowDown") return view.endOfTextblock("down");
  const { parent, parentOffset } = view.state.selection.$head;
  return parentOffset === (dir > 0 ? parent.content.size : 0);
}

/** Before the first letter of code Blink stands outside the box of the code, which reads as the end of it. */
function atFirstLetter({ parent, parentOffset }: ResolvedPos): boolean {
  return !!parent.type.spec.code && [...parent.textBetween(0, parentOffset)].length === 1;
}

/**
 * Words selected over the edge of a block. The browser stops at a divider, an equation, a picture or a toggle, and
 * the table engine gives up what was selected before the table. Here the selection goes on in the next line there is,
 * and a table that is entered from outside is taken whole.
 */
function byLine(state: EditorState, view: EditorView, key: ArrowKey): Transaction | null {
  const { $anchor, $head } = state.selection;
  const dir = wayOf(view, key);
  const upDown = key === "ArrowUp" || key === "ArrowDown";
  const { pos } = $head;
  const to = (at: number): Transaction =>
    state.tr.setSelection(TextSelection.create(state.doc, $anchor.pos, at));
  const grows = pos === $anchor.pos || dir > 0 === pos > $anchor.pos;
  const inside = tableWithout($head, $anchor.pos);
  const far = inside && grows ? edgeOf(state, inside, dir) : pos;
  if (far !== null && far !== pos) return to(far);
  if (!inside && !leavesLine(view, key, dir))
    return !upDown && dir < 0 && atFirstLetter($head) ? to($head.start()) : null;
  const box = inside ?? { from: $head.before(), to: $head.after() };
  const at = nextText(state, dir > 0 ? box.to : box.from, dir);
  if (at === null) return inside ? state.tr : null;
  const entered = tableWithout(state.doc.resolve(at), $anchor.pos);
  // The browser knows better where a line above or below goes on.
  if (upDown && !inside && !entered) return null;
  return to(entered && grows ? (edgeOf(state, entered, dir) ?? at) : at);
}

/** Cells: from the edge of the words in one, then cell by cell. At the edge of the table nothing more happens. */
function byCell(
  state: EditorState,
  view: EditorView,
  key: ArrowKey,
  { CellSelection, nextCell }: CellTools,
): Transaction | null {
  const sel = state.selection;
  const axis = key === "ArrowUp" || key === "ArrowDown" ? "vert" : "horiz";
  const dir = wayOf(view, key);
  let $from: ResolvedPos;
  let $to: ResolvedPos;
  if (sel instanceof CellSelection) {
    $from = sel.$anchorCell;
    $to = sel.$headCell;
  } else {
    const { $anchor, $head } = sel;
    let d = $head.depth;
    while (d > 0 && !/^table(Cell|Header)$/.test($head.node(d).type.name)) d--;
    if (d === 0 || $anchor.pos <= $head.before(d) || $anchor.pos >= $head.after(d)) return null;
    const edge = nextText(state, dir > 0 ? $head.end(d) : $head.start(d), dir > 0 ? -1 : 1);
    const last = $head.sameParent(state.doc.resolve(edge ?? $head.pos));
    const out =
      axis === "vert" ? last && view.endOfTextblock(dir > 0 ? "down" : "up") : $head.pos === edge;
    if (!out) return null;
    $from = $to = state.doc.resolve($head.before(d));
    // In the last row the words are taken to their end, as in a line at the end of the page.
    if (axis === "vert" && edge !== null && !nextCell($to, axis, dir))
      return state.tr.setSelection(TextSelection.create(state.doc, $anchor.pos, edge));
  }
  const $next = nextCell($to, axis, wayOf(view, key, $to.pos));
  return $next ? state.tr.setSelection(new CellSelection($from, $next)) : state.tr;
}

/** Shift with an arrow: one step more, or one less, at the moving end. The browser does it inside a line of text. */
export function shiftArrow(key: ArrowKey): ProseCommand {
  return (state, dispatch, view) => {
    const sel = state.selection;
    if (!view) return false;
    let tr: Transaction | null = null;
    if (sel instanceof BlockRangeSelection) {
      if (key !== "ArrowUp" && key !== "ArrowDown") return false;
      tr = byBlock(state, sel, wayOf(view, key));
    } else {
      const tools = state.schema.nodes["table"]?.spec["satrainCells"] as CellTools | undefined; // as-ok: set by the table feature
      tr = tools ? byCell(state, view, key, tools) : null;
      if (!tr && sel instanceof TextSelection) tr = byLine(state, view, key);
    }
    if (!tr) return false;
    if (tr.selectionSet) dispatch?.(tr.scrollIntoView());
    return true;
  };
}
