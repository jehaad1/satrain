import { CLOSE_AFTER_META } from "../events/types.ts";
import { closeHistory, type EditorState, Fragment, type Transaction } from "../kernel/index.ts";
import { isList, joinAt, restOf } from "./join.ts";
import { type BlockSpan, isItem, land, landingAt } from "./land.ts";
import { selectionAfter } from "./move.ts";

/** The selected items of the innermost list, or `null` outside lists. */
function itemsOf(state: EditorState): BlockSpan | null {
  const { $from, $to } = state.selection;
  const range = $from.blockRange($to, isList);
  return range && isList(range.parent) ? { from: range.start, to: range.end } : null;
}

/**
 * What stands below the items inside the item that holds their list becomes theirs, so that it stays right below them
 * when they move out. Returns the items with what they took in.
 */
function takeRest(tr: Transaction, span: BlockSpan): BlockSpan {
  const $to = tr.doc.resolve(span.to);
  const list = $to.parent;
  const outer = $to.node(-1);
  const end = $to.end(-1);
  const index = $to.index();
  let rest = Fragment.empty;
  if (index < list.childCount)
    rest = rest.addToEnd(list.type.create(restOf(list, index), list.content.cut($to.parentOffset)));
  rest = rest.append(outer.content.cut($to.after() - $to.start(-1)));
  if (rest.size === 0) return span;
  if ($to.after() < end) tr.delete($to.after(), end);
  if (index < list.childCount) tr.delete(span.to, $to.end());
  const inside = span.to - 1;
  tr.insert(inside, rest);
  const size = tr.doc.content.size;
  joinAt(tr, inside);
  return { from: span.from, to: span.to + rest.size - (size - tr.doc.content.size) };
}

/**
 * Tab and Shift-Tab where a list stands in, or below, a list of another kind: the items go one level up behind the item
 * that held them, or under the last item of the list above them, and stay what they are (a task keeps its tick).
 */
export function nestAcross(
  state: EditorState,
  dispatch: (tr: Transaction) => void,
  dir: "in" | "out",
): void {
  let span = itemsOf(state);
  if (!span) return;
  const tr = closeHistory(state.tr).setMeta(CLOSE_AFTER_META, true);
  const $list = state.doc.resolve(state.doc.resolve(span.from).before());
  let to: number;
  if (dir === "in") {
    if (!isList($list.nodeBefore) || !isItem($list.nodeBefore.lastChild)) return;
    to = $list.pos - 2;
  } else {
    if (!isItem($list.parent)) return;
    span = takeRest(tr, span);
    to = tr.doc.resolve($list.pos).after();
  }
  const at = landingAt(tr.doc, span, to);
  if (!at || at.noop) return;
  const before = tr.selection;
  const landed = land(tr, span, at);
  dispatch(tr.setSelection(selectionAfter(tr, before, span, landed)).scrollIntoView());
}
