import { CLOSE_AFTER_META } from "../events/types.ts";
import {
  BlockRangeSelection,
  closeHistory,
  type EditorState,
  type Transaction,
} from "../kernel/index.ts";
import { type Beside, type BlockSpan, type Landing, land, landBeside } from "./land.ts";

/**
 * The transaction of a drop: the blocks of `span` go to `at` (`copy`: a copy of them does) and are selected there. One
 * undo step. `null` when nothing would change.
 *
 * @example
 * const at = landingAt(state.doc, span, pos);
 * const tr = at && placeBlocks(state, span, at);
 * if (tr) editor.tiptap.view.dispatch(tr);
 * @since 0.1.0
 */
export function placeBlocks(
  state: EditorState,
  span: BlockSpan,
  at: Landing | Beside,
  copy = false,
): Transaction | null {
  if (at.noop && !copy) return null;
  const tr = closeHistory(state.tr).setMeta(CLOSE_AFTER_META, true);
  const landed = "side" in at ? landBeside(tr, span, at, copy) : land(tr, span, at, copy);
  return tr
    .setSelection(new BlockRangeSelection(tr.doc.resolve(landed.from), tr.doc.resolve(landed.to)))
    .scrollIntoView();
}

/**
 * Select the blocks of a range, without scrolling (a drag marks what it holds).
 *
 * @example
 * editor.tiptap.view.dispatch(selectBlocks(editor.tiptap.state, { from, to }));
 * @since 0.1.0
 */
export function selectBlocks(state: EditorState, span: BlockSpan): Transaction {
  const { doc, tr } = state;
  return tr.setSelection(new BlockRangeSelection(doc.resolve(span.from), doc.resolve(span.to)));
}
