import { ANNOUNCE_META, CLOSE_AFTER_META } from "../events/types.ts";
import {
  BlockRangeSelection,
  closeHistory,
  type EditorState,
  NodeSelection,
  type Selection,
  TextSelection,
  type Transaction,
} from "../kernel/index.ts";
import { type BlockSpan, type Landed, land, nextLanding } from "./land.ts";

/** The selection of `before`, carried along with the blocks it was in. */
export function selectionAfter(
  tr: Transaction,
  before: Selection,
  span: BlockSpan,
  landed: Landed,
): Selection {
  const { doc } = tr;
  if (before instanceof BlockRangeSelection) {
    const from = doc.resolve(landed.from);
    const to = doc.resolve(landed.to);
    return before.head < before.anchor
      ? new BlockRangeSelection(to, from)
      : new BlockRangeSelection(from, to);
  }
  // A list that joined its neighbor lost its own two edges.
  const shift = landed.from - span.from - (span.to - span.from - (landed.to - landed.from)) / 2;
  if (before instanceof NodeSelection) return NodeSelection.create(doc, before.from + shift);
  // A range that reaches outside the moved block is cut to it: the rest was never part of the move.
  const place = (pos: number): number =>
    Math.min(Math.max(Math.min(Math.max(pos, span.from), span.to) + shift, landed.from), landed.to);
  return TextSelection.between(doc.resolve(place(before.anchor)), doc.resolve(place(before.head)));
}

/**
 * Move blocks one place up or down through everything a drag can go through (see `nextLanding`). At the end of the page
 * the key is taken and nothing changes.
 */
export function moveThrough(
  state: EditorState,
  dispatch: (tr: Transaction) => void,
  span: BlockSpan,
  dir: -1 | 1,
): void {
  const at = nextLanding(state.doc, span, dir);
  if (!at) return;
  const tr = closeHistory(state.tr).setMeta(CLOSE_AFTER_META, true);
  const landed = land(tr, span, at);
  tr.setSelection(selectionAfter(tr, state.selection, span, landed));
  const $at = tr.doc.resolve(landed.from);
  tr.setMeta(ANNOUNCE_META, {
    key: "block.moved",
    params: { position: $at.index() + 1, count: $at.parent.childCount },
  });
  dispatch(tr.scrollIntoView());
}
