import { BlockRangeSelection, collapseToText, type ProseCommand } from "../../kernel/index.ts";
import { selectBlocks } from "./select.ts";

/** Up and down on a block selection: the block next to it. With Shift: `arrows.ts`. */
export function moveBlockSelection(dir: -1 | 1): ProseCommand {
  return (state, dispatch) => {
    const sel = state.selection;
    if (!(sel instanceof BlockRangeSelection)) return false;
    const next = dir === 1 ? sel.$to.nodeAfter : sel.$from.nodeBefore;
    if (next && dispatch)
      dispatch(
        state.tr
          .setSelection(selectBlocks(state, dir === 1 ? sel.to : sel.from - next.nodeSize))
          .scrollIntoView(),
      );
    return true;
  };
}

/** `Enter` on a block selection: edit: caret at the end of the first block. */
export const enterBlockSelection: ProseCommand = (state, dispatch) => {
  const sel = state.selection;
  if (!(sel instanceof BlockRangeSelection)) return false;
  if (dispatch) dispatch(state.tr.setSelection(collapseToText(state, sel, true)).scrollIntoView());
  return true;
};
