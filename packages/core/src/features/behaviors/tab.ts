import {
  BlockRangeSelection,
  closeHistory,
  type ProseCommand,
  TextSelection,
} from "../../kernel/index.ts";
import { type BehaviorOptions, LISTS, TEXT_BLOCKS } from "./helpers.ts";

const MAX_INDENT = 8;

/** Indent / outdent the block at the caret, or every selected one, by changing its `indent` attribute. */
export function indentBlock(delta: 1 | -1): ProseCommand {
  return (state, dispatch) => {
    const { from, to, $from, $to } = state.selection;
    const several = !$from.sameParent($to) || !$from.parent.isTextblock;
    const tr = state.tr;
    let found = false;
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (!TEXT_BLOCKS.has(node.type.name) || !("indent" in (node.type.spec.attrs ?? {}))) {
        // Items indent by their own rule; a table in the middle of a selection is one block, not its cells.
        const whole = pos >= from && node.type.spec["tableRole"] !== undefined;
        return !(several && (LISTS.has(node.type.name) || whole));
      }
      found = true;
      const current = typeof node.attrs["indent"] === "number" ? node.attrs["indent"] : 0;
      const next = Math.min(MAX_INDENT, Math.max(0, current + delta));
      if (next !== current) tr.setNodeAttribute(pos, "indent", next === 0 ? null : next);
      return false;
    });
    // At the limit: consumed (no focus jump). Each step is its own undo step, however fast the keys repeat.
    if (found && dispatch && tr.docChanged) dispatch(closeHistory(tr));
    return found;
  };
}

/** One block selected as a block: `Tab` belongs to the browser, so `Esc`, `Tab` is the way out by keyboard. */
export const tabLeaves: ProseCommand = ({ selection }) =>
  selection instanceof BlockRangeSelection && selection.blocks.length === 1;

/** `Tab`/`Shift-Tab` for paragraphs and headings outside lists and code (lists own their Tab). */
export function blockTab(opts: BehaviorOptions, outdent: boolean): ProseCommand {
  return (state, dispatch, view) =>
    opts.tabMode === "indent" &&
    // In a line that cannot be indented (a toggle's title) the key does nothing; it never leaves the page.
    (indentBlock(outdent ? -1 : 1)(state, dispatch, view) ||
      state.selection instanceof TextSelection);
}
