import { isRemote, undoOf } from "../../internal/transactions.ts";
import {
  type EditorState,
  type ProseCommand,
  type ProseNode,
  type ResolvedPos,
  Selection,
  TextSelection,
  type Transaction,
} from "../../kernel/index.ts";
import { joinAt } from "../../placement/join.ts";
import { takeOut } from "../../placement/land.ts";
import { LIST_ITEMS, LISTS } from "./helpers.ts";
import { isSelectableBlock, selectNode } from "./pick.ts";

/** A block and where it starts. */
interface At {
  readonly pos: number;
  readonly node: ProseNode;
}

/** What a line can be in and still be one text with the line above or below: not a cell, a column or a toggle. */
const isSoft = (node: ProseNode): boolean =>
  LISTS.has(node.type.name) ||
  LIST_ITEMS.has(node.type.name) ||
  node.type.name === "blockquote" ||
  node.type.name === "callout";

const isProse = (node: ProseNode): boolean => node.isTextblock && node.type.name !== "codeBlock";

/** The line or block next to the line of `$at` on the page. `"wall"`: the edge of a cell, a column, a toggle's body. */
function neighbor($at: ResolvedPos, dir: -1 | 1): At | "wall" | null {
  for (let depth = $at.depth - 1; depth >= 0; depth--) {
    const parent = $at.node(depth);
    const index = $at.index(depth) + dir;
    let node = index < 0 ? null : parent.maybeChild(index);
    if (node) {
      let pos = dir === 1 ? $at.after(depth + 1) : $at.before(depth + 1) - node.nodeSize;
      while (isSoft(node)) {
        const child: ProseNode | null = dir === 1 ? node.firstChild : node.lastChild;
        if (!child) break;
        pos = dir === 1 ? pos + 1 : pos + node.nodeSize - 1 - child.nodeSize;
        node = child;
      }
      return { pos, node };
    }
    if (depth > 0 && !isSoft(parent)) return "wall";
  }
  return null;
}

/** Take a line away with every quote, item and list it leaves empty; lists that touch then are one. */
function dropLine(tr: Transaction, { pos, node }: At): number {
  let $line = tr.doc.resolve(pos);
  let size = node.nodeSize;
  while (isSoft($line.parent) && $line.parent.childCount === 1) {
    size = $line.parent.nodeSize;
    $line = tr.doc.resolve($line.before());
  }
  tr.delete($line.pos, $line.pos + size);
  joinAt(tr, $line.pos);
  return $line.pos;
}

/** What is under an item whose own line goes: it needs a new place, unless its next line can stand for the item. */
function childrenLeft(doc: ProseNode, { pos, node }: At): readonly ProseNode[] {
  const { parent } = doc.resolve(pos);
  if (!LIST_ITEMS.has(parent.type.name) || parent.firstChild !== node) return [];
  const rest = parent.children.slice(1);
  return rest[0]?.type.name === "paragraph" ? [] : rest;
}

/** The text of `second` goes to the end of `first`; the caret stands between the two. One transaction. */
function joinLines(state: EditorState, first: At, second: At): Transaction {
  const end = first.pos + first.node.nodeSize - 1;
  const moved = state.tr;
  const rest = childrenLeft(moved.doc, second);
  if (rest.length > 0) {
    const item = moved.doc.resolve(second.pos);
    dropLine(moved, { pos: item.before(), node: item.parent });
    const after = first.pos + first.node.nodeSize;
    moved.insert(after, rest);
    joinAt(moved, after + rest.reduce((sum, n) => sum + n.nodeSize, 0));
  } else dropLine(moved, second);
  if (second.node.childCount > 0) moved.insert(end, second.node.content);
  // Mostly the same page comes of taking away what is between the two. The words then stay where they are, and what
  // somebody else writes in them at this moment stays too.
  const cut = state.tr.delete(end, second.pos + 1);
  const tr = cut.doc.eq(moved.doc) ? cut : moved;
  return tr.setSelection(TextSelection.create(tr.doc, end)).scrollIntoView();
}

/**
 * Words were selected from a line above into the first line of an item with sub-items, and taken away or replaced. What
 * is left of that line stands above now, and the engine keeps an empty item (with a tick, perhaps) to hold what was
 * under it. It goes, as it does when two lines are joined.
 */
export function dropEmptied(
  trs: readonly Transaction[],
  before: EditorState,
  now: EditorState,
): Transaction | null {
  const { $from, $to } = before.selection;
  if ($to.depth < 2 || $from.pos >= $to.before(-1)) return null;
  const item = $to.node(-1);
  if (!LIST_ITEMS.has(item.type.name) || $to.index(-1) > 0 || item.childCount < 2) return null;
  if (trs.some((tr) => isRemote(tr) || undoOf(tr))) return null;
  const map = (pos: number, assoc: -1 | 1): ResolvedPos =>
    now.doc.resolve(trs.reduce((at, tr) => tr.mapping.map(at, assoc), pos));
  const $under = map($to.after(), 1);
  const $first = map($from.pos, -1);
  const line = $under.parent.firstChild;
  if (!LIST_ITEMS.has($under.parent.type.name) || $under.index() !== 1 || !line) return null;
  if (!line.isTextblock || line.content.size > 0 || !$first.parent.isTextblock) return null;
  const below = neighbor($first, 1);
  if (!below || below === "wall" || below.node !== line) return null;
  const tr = joinLines(now, { pos: $first.before(), node: $first.parent }, below);
  return tr.setSelection(now.selection.map(tr.doc, tr.mapping));
}

/**
 * Between text and code the caret crosses and nothing joins: code has no bold and no links, so a line pulled into it
 * would lose them. An empty line goes.
 */
export const crossCode =
  (dir: -1 | 1): ProseCommand =>
  (state, dispatch) => {
    const { $from, empty } = state.selection;
    const { parent } = $from;
    const edge = dir === 1 ? parent.content.size : 0;
    if (!empty || $from.depth < 1 || !parent.isTextblock || $from.parentOffset !== edge)
      return false;
    const next = neighbor($from, dir);
    if (!next || next === "wall" || !next.node.isTextblock) return false;
    const own = isProse(parent);
    if (own === isProse(next.node)) return false;
    if (!own) return true;
    if (dispatch) {
      const tr = state.tr;
      let at = dir === 1 ? next.pos + 1 : next.pos + next.node.nodeSize - 1;
      const line: At = { pos: $from.before(), node: parent };
      if (parent.content.size === 0 && childrenLeft(state.doc, line).length === 0) {
        dropLine(tr, line);
        at = tr.mapping.map(at);
      }
      dispatch(tr.setSelection(TextSelection.create(tr.doc, at)).scrollIntoView());
    }
    return true;
  };

/** Backspace at the start of a line whose neighbor above is in a list, a quote or a callout. */
export const joinAbove: ProseCommand = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const { parent } = $from;
  if (!empty || $from.parentOffset > 0 || !isProse(parent) || $from.depth < 1) return false;
  const own: At = { pos: $from.before(), node: parent };
  const home = $from.node(-1);
  if ($from.index(-1) === 0) {
    if (home.type.name !== "column") return false; // an item, a quote: the line leaves it first
    if (dispatch && home.childCount === 1 && parent.content.size === 0) {
      const tr = state.tr;
      const dir = $from.index(-2) === 0 ? 1 : -1; // to the column that stays beside it
      takeOut(tr, { from: own.pos, to: $from.after() });
      const at = tr.doc.resolve(tr.mapping.map($from.before(-1), dir));
      dispatch(tr.setSelection(Selection.near(at, dir)).scrollIntoView());
    }
    return true;
  }
  const above = neighbor($from, -1);
  if (!above || above === "wall" || home.child($from.index(-1) - 1) === above.node) return false;
  if (isProse(above.node)) {
    dispatch?.(joinLines(state, above, own));
    return true;
  }
  if (!isSelectableBlock(above.node)) return false;
  if (dispatch) {
    const tr = state.tr;
    if (parent.content.size === 0) dropLine(tr, own);
    dispatch(selectNode(tr, above.pos).scrollIntoView());
  }
  return true;
};

/** Delete at the end of a line: the same downward. An empty line goes and what is below stays what it is. */
export const joinBelow: ProseCommand = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const { parent } = $from;
  if (!empty || $from.parentOffset < parent.content.size || !isProse(parent)) return false;
  if (parent.type.name === "toggleSummary" || $from.depth < 1) return false;
  const below = neighbor($from, 1);
  if (below === "wall") return $from.node(-1).type.name === "column";
  if (!below) return false;
  const own: At = { pos: $from.before(), node: parent };
  if (parent.content.size === 0 && childrenLeft(state.doc, own).length === 0) {
    if (dispatch) {
      const tr = state.tr;
      const at = dropLine(tr, own);
      const next = tr.mapping.map(below.pos);
      if (isSelectableBlock(below.node)) selectNode(tr, next);
      else tr.setSelection(Selection.near(tr.doc.resolve(Math.max(at, next)), 1));
      dispatch(tr.scrollIntoView());
    }
    return true;
  }
  if (isProse(below.node)) {
    if ($from.node(-1).maybeChild($from.index(-1) + 1) === below.node) return false; // the engine's own join
    dispatch?.(joinLines(state, own, below));
    return true;
  }
  if (!isSelectableBlock(below.node)) return false;
  dispatch?.(selectNode(state.tr, below.pos).scrollIntoView());
  return true;
};
