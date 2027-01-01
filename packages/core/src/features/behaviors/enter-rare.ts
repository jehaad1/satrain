import {
  AllSelection,
  BlockRangeSelection,
  chainCommands,
  NodeSelection,
  type ProseCommand,
} from "../../kernel/index.ts";
import {
  type BehaviorOptions,
  caretAt,
  EXIT_CONTAINERS,
  emptyParagraph,
  FLOW_CONTAINERS,
  inheritedAttrs,
  insertAfterAndEnter,
  LIST_ITEMS,
  LISTS,
  TEXT_BLOCKS,
} from "./helpers.ts";
import { across, underOther } from "./list-tab.ts";

/** `Enter` in code: auto-indent, and three Enters at the end leave the block. */
function codeEnter(opts: BehaviorOptions): ProseCommand {
  return (state, dispatch) => {
    const sel = state.selection;
    const { $from } = sel;
    if ($from.parent.type.name !== "codeBlock") return false;
    if (!dispatch) return true;
    const tr = state.tr;
    if (!sel.empty) tr.deleteSelection();
    const $pos = tr.selection.$from;
    const text = $pos.parent.textContent;
    const before = text.slice(0, $pos.parentOffset);
    const atEnd = $pos.parentOffset === $pos.parent.content.size;
    if (opts.exitOnTripleEnter && atEnd && /\n\n$/.test(before)) {
      const p = emptyParagraph(state);
      if (!p) return false;
      const end = $pos.end();
      tr.delete(end - 2, end);
      const after = tr.mapping.map($pos.after());
      insertAfterAndEnter(tr, after, p);
      dispatch(tr.scrollIntoView());
      return true;
    }
    const line = before.slice(before.lastIndexOf("\n") + 1);
    const indent = /^[ \t]*/.exec(line)?.[0] ?? "";
    const extra = /[{([:]\s*$/.test(line) ? opts.codeIndent : "";
    tr.insertText(`\n${indent}${extra}`);
    dispatch(tr.scrollIntoView());
    return true;
  };
}

/** `Enter` at the end of a list item that has children → new first child. */
function listEnterFirstChild(opts: BehaviorOptions): ProseCommand {
  return (state, dispatch) => {
    if (opts.listEnterWithChildren !== "firstChild") return false;
    const sel = state.selection;
    if (!sel.empty) return false;
    const { $from } = sel;
    const itemDepth = $from.depth - 1;
    if (itemDepth < 1 || !LIST_ITEMS.has($from.node(itemDepth).type.name)) return false;
    const item = $from.node(itemDepth);
    if ($from.parent !== item.firstChild || $from.parent.content.size === 0) return false;
    if ($from.parentOffset !== $from.parent.content.size) return false;
    const nested = item.childCount > 1 ? item.child(1) : null;
    if (!nested || !LISTS.has(nested.type.name)) return false;
    const itemType = nested.firstChild?.type;
    if (!itemType) return false;
    const newItem = itemType.createAndFill(
      itemType.name === "taskItem" ? { checked: false } : null,
    );
    if (!newItem) return false;
    if (dispatch) {
      const nestedStart = $from.after(); // after the first paragraph = start of the nested list node
      const tr = state.tr.insert(nestedStart + 1, newItem);
      caretAt(tr, nestedStart + 3);
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

/** `Enter` on the empty last paragraph of a callout / quote leaves the container. */
const exitContainer: ProseCommand = (state, dispatch) => {
  const sel = state.selection;
  if (!sel.empty) return false;
  const { $from } = sel;
  const parent = $from.parent;
  const depth = $from.depth - 1;
  if (parent.type.name !== "paragraph" || parent.content.size !== 0 || depth < 1) return false;
  const container = $from.node(depth);
  if (!EXIT_CONTAINERS.has(container.type.name)) return false;
  if ($from.index(depth) !== container.childCount - 1) return false;
  if (!dispatch) return true;
  const tr = state.tr;
  const containerPos = $from.before(depth);
  if (container.childCount === 1) {
    // The only child is empty: the container simply becomes that paragraph.
    tr.replaceWith(containerPos, $from.after(depth), parent);
    caretAt(tr, containerPos + 1);
  } else {
    const p = emptyParagraph(state, inheritedAttrs(parent, parent.type, false));
    if (!p) return false;
    tr.delete($from.before(), $from.after());
    insertAfterAndEnter(tr, tr.mapping.map($from.after(depth)), p);
  }
  dispatch(tr.scrollIntoView());
  return true;
};

/** `Enter` in a caption goes to the line under the picture; there is one when nothing to write in follows (EC-MED-22). */
const captionEnter: ProseCommand = (state, dispatch) => {
  const { $from, $to } = state.selection;
  const { isolating } = $from.parent.type.spec;
  if (!$from.parent.isTextblock || !isolating || !$from.sameParent($to)) return false;
  const after = $from.after();
  const below = state.doc.nodeAt(after);
  const { tr } = state;
  if (below && TEXT_BLOCKS.has(below.type.name)) caretAt(tr, after + 1);
  else {
    const p = emptyParagraph(state);
    if (!p || !$from.node(-1).canReplaceWith($from.indexAfter(-1), $from.indexAfter(-1), p.type))
      return false;
    insertAfterAndEnter(tr, after, p);
  }
  dispatch?.(tr.scrollIntoView());
  return true;
};

/** `Enter` in an empty item under an item of another kind: one level up, still an item of its kind. */
const emptyItemOut: ProseCommand = (state, dispatch, view) =>
  state.selection.empty &&
  state.selection.$from.parent.content.size === 0 &&
  state.selection.$from.node(-1)?.childCount === 1 &&
  underOther(state) &&
  across("out")(state, dispatch, view);

/** `Mod-Enter` with blocks / an atom / everything selected: a new paragraph after the selection (never replaces it). */
const modEnterAfterSelection: ProseCommand = (state, dispatch) => {
  const sel = state.selection;
  if (
    !(
      sel instanceof BlockRangeSelection ||
      sel instanceof NodeSelection ||
      sel instanceof AllSelection
    )
  )
    return false;
  const p = emptyParagraph(state);
  if (!p) return false;
  if (dispatch) dispatch(insertAfterAndEnter(state.tr, sel.to, p).scrollIntoView());
  return true;
};

/** `Mod-Enter` elsewhere: climb out of every flow container and add a paragraph after the outermost one. */
const modEnterExitBelow: ProseCommand = (state, dispatch) => {
  const { $from } = state.selection;
  if (!$from.parent.isTextblock) return false;
  let depth = $from.depth;
  while (depth > 1 && FLOW_CONTAINERS.has($from.node(depth - 1).type.name)) depth--;
  const p = emptyParagraph(state);
  if (!p) return false;
  if (dispatch) dispatch(insertAfterAndEnter(state.tr, $from.after(depth), p).scrollIntoView());
  return true;
};

/** `Mod-Enter`: what a feature does with it here (open a toggle, check a task), else a new paragraph below the container. */
export function modEnter(own: ProseCommand): ProseCommand {
  return chainCommands(modEnterAfterSelection, own, modEnterExitBelow);
}

/** `Enter` where it is not simply a new line: in a caption, in code, before nested items, out of a quote or a callout. */
export const rareEnter = (opts: BehaviorOptions): ProseCommand =>
  chainCommands(
    captionEnter,
    codeEnter(opts),
    listEnterFirstChild(opts),
    emptyItemOut,
    exitContainer,
  );
