import {
  AllSelection,
  BlockRangeSelection,
  type EditorState,
  NodeSelection,
  type ProseCommand,
  type Selection,
  TextSelection,
} from "../../kernel/index.ts";
import { isBlockLevel, selectBlocks } from "./select.ts";

/** Does the selection `[from, to]` lie strictly inside `[a, b]` (and differ from it)? */
export const strictlyInside = (from: number, to: number, a: number, b: number): boolean =>
  a <= from && to <= b && (a < from || to < b);

/** The ladder of `Mod-a` and expand-selection above the word level: block text → each container → the document. */
export function stagedCandidates(state: EditorState): Selection[] {
  const $head = state.selection.$head;
  const candidates: Selection[] = [];
  if (
    $head.parent.isTextblock &&
    !(state.selection instanceof NodeSelection) &&
    !(state.selection instanceof BlockRangeSelection)
  ) {
    candidates.push(TextSelection.create(state.doc, $head.start(), $head.end()));
  }
  for (let d = $head.depth - 1; d >= 1; d--) {
    const container = $head.node(d);
    if (container.childCount < 2 && d === $head.depth - 1) continue;
    const { firstChild, lastChild } = container;
    if (!firstChild || !lastChild || !isBlockLevel(firstChild)) continue;
    const last = $head.end(d) - lastChild.nodeSize;
    candidates.push(selectBlocks(state, $head.start(d), last));
  }
  candidates.push(new AllSelection(state.doc));
  return candidates;
}

/**
 * Staged `Mod-a`: block text → each enclosing container → the whole document. The
 * page stays where it is: the end of a long document is not what somebody asked to see (EC-SEL-50).
 */
export const selectAllStaged: ProseCommand = (state, dispatch) => {
  const { from, to } = state.selection;
  const next = stagedCandidates(state).find((c) => strictlyInside(from, to, c.from, c.to));
  if (!next) return state.selection instanceof AllSelection;
  if (dispatch) dispatch(state.tr.setSelection(next));
  return true;
};
