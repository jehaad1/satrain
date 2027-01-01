import {
  BlockRangeSelection,
  chainCommands,
  closeHistory,
  GapCursor,
  liftListItem,
  NodeSelection,
  type ProseCommand,
  type ProseNode,
  TextSelection,
} from "../../kernel/index.ts";
import { leaveItem } from "../../placement/join.ts";
import { landAt, takeOut } from "../../placement/land.ts";
import { caretAt, depthOf, emptyParagraph, LIST_ITEMS } from "./helpers.ts";
import { crossCode, joinAbove, joinBelow } from "./join-lines.ts";
import { across, underOther } from "./list-tab.ts";
import { isSelectableBlock, selectNode } from "./pick.ts";
import { indentBlock } from "./tab.ts";

/** Delete a block selection in ONE transaction; the caret lands in the block after it, or before it at the end (EC-SEL-12). */
export const deleteBlockSelection: ProseCommand = (state, dispatch) => {
  const sel = state.selection;
  if (!(sel instanceof BlockRangeSelection)) return false;
  if (!dispatch) return true;
  const tr = closeHistory(state.tr);
  takeOut(tr, { from: sel.from, to: sel.to });
  landAt(tr, tr.mapping.map(sel.to));
  dispatch(tr.scrollIntoView());
  return true;
};

/** Heading → paragraph on the first Backspace at its start. */
const headingToParagraph: ProseCommand = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset !== 0 || $from.parent.type.name !== "heading") return false;
  const paragraph = state.schema.nodes["paragraph"];
  if (!paragraph) return false;
  if (dispatch) {
    const keep: Record<string, unknown> = {};
    for (const key of [
      "id",
      "dir",
      "textAlign",
      "indent",
      "lineHeight",
      "textColor",
      "backgroundColor",
    ]) {
      const v = $from.parent.attrs[key];
      if (v !== undefined && v !== null) keep[key] = v;
    }
    dispatch(state.tr.setNodeMarkup($from.before(), paragraph, keep).scrollIntoView());
  }
  return true;
};

/** At the start of an item: a nested one goes one level up, one of the outer list becomes a line of the page. */
const leaveList: ProseCommand = (state, dispatch, view) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset > 0 || $from.depth < 2 || $from.index(-1) > 0) return false;
  const item = $from.node(-1).type;
  if (!LIST_ITEMS.has(item.name)) return false;
  if ($from.depth > 3 && $from.node(-3).type === item)
    return liftListItem(item)(state, dispatch, view);
  if (underOther(state)) return across("out")(state, dispatch, view);
  if (dispatch) {
    const tr = state.tr;
    leaveItem(tr, $from.before(-1));
    dispatch(tr.scrollIntoView());
  }
  return true;
};

/** An indented line loses one indent before it joins the line above. */
const outdentAtStart: ProseCommand = (state, dispatch, view) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset !== 0 || !$from.parent.attrs["indent"]) return false;
  return indentBlock(-1)(state, dispatch, view);
};

/** Code block at start: empty → paragraph; non-empty → no-op (never merge code into prose by accident). */
const codeBackspace: ProseCommand = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset !== 0 || $from.parent.type.name !== "codeBlock") return false;
  if ($from.parent.content.size === 0) {
    const paragraph = state.schema.nodes["paragraph"];
    if (!paragraph) return false;
    if (dispatch)
      dispatch(state.tr.setNodeMarkup($from.before(), paragraph, null).scrollIntoView());
  }
  return true;
};

/** Backspace at the start of a toggle summary: unwrap the toggle without losing anything. */
const toggleBackspace: ProseCommand = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset !== 0 || $from.parent.type.name !== "toggleSummary")
    return false;
  const depth = $from.depth - 1;
  const toggle = $from.node(depth);
  if (toggle.type.name !== "toggle") return false;
  if (!dispatch) return true;
  const paragraph = state.schema.nodes["paragraph"];
  const summary = toggle.child(0);
  const body = toggle.child(1);
  const blocks: ProseNode[] = [];
  const bodyBlocks: ProseNode[] = [];
  body.forEach((child) => {
    bodyBlocks.push(child);
  });
  const [only] = bodyBlocks;
  const bodyIsBlank =
    !only || (bodyBlocks.length === 1 && only.type === paragraph && only.content.size === 0);
  // The line is the toggle it was: its id (by which others who write in it find it), its color and its direction.
  if (paragraph && (summary.content.size > 0 || bodyIsBlank))
    blocks.push(paragraph.create(toggle.attrs, summary.content));
  if (!bodyIsBlank) blocks.push(...bodyBlocks);
  const tr = state.tr.replaceWith($from.before(depth), $from.after(depth), blocks);
  caretAt(tr, $from.before(depth) + 1);
  dispatch(tr.scrollIntoView());
  return true;
};

/**
 * Backspace at the start of a text block whose previous sibling is an atom or an isolating container:
 * select it (second press deletes it). An EMPTY block is removed first.
 */
const selectPreviousBlock: ProseCommand = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset !== 0 || !$from.parent.isTextblock || $from.depth < 1)
    return false;
  if (depthOf($from, (n) => LIST_ITEMS.has(n.type.name)) >= 0) return false;
  const depth = $from.depth - 1;
  const index = $from.index(depth);
  if (index === 0) return false;
  const prev = $from.node(depth).child(index - 1);
  if (!isSelectableBlock(prev) || prev.isTextblock) return false;
  if (!dispatch) return true;
  const start = $from.before();
  const prevPos = start - prev.nodeSize;
  const tr = state.tr;
  if ($from.parent.content.size === 0) tr.delete(start, $from.after());
  selectNode(tr, prevPos);
  dispatch(tr.scrollIntoView());
  return true;
};

/** A selected atom block that is the ONLY block of the document is replaced by an empty paragraph. */
const deleteLoneAtom: ProseCommand = (state, dispatch) => {
  const sel = state.selection;
  if (!(sel instanceof NodeSelection) || state.doc.childCount !== 1) return false;
  const p = emptyParagraph(state);
  if (!p) return false;
  if (dispatch) {
    const tr = state.tr.replaceWith(0, state.doc.content.size, p);
    dispatch(tr.setSelection(TextSelection.create(tr.doc, 1)).scrollIntoView());
  }
  return true;
};

/**
 * Backspace / Delete at a gap cursor (the caret between two atom blocks, or before/after an atom at the document
 * edge): select the neighboring block: first press selects, second deletes (EC-SEL-03). Without this the key falls
 * through to the list keymap, which assumes a textblock caret and throws on a depth-0 position.
 */
const gapCursorKey =
  (side: "before" | "after"): ProseCommand =>
  (state, dispatch) => {
    const sel = state.selection;
    if (!(sel instanceof GapCursor)) return false;
    const neighbour = side === "before" ? sel.$from.nodeBefore : sel.$from.nodeAfter;
    if (dispatch && neighbour && NodeSelection.isSelectable(neighbour)) {
      const pos = side === "before" ? sel.from - neighbour.nodeSize : sel.from;
      dispatch(state.tr.setSelection(NodeSelection.create(state.doc, pos)).scrollIntoView());
    }
    return true; // consumed either way: nothing else may interpret a gap caret as text
  };

/** Backspace resolution chain (before the engine's undo-input-rule / join / select defaults). */
export const backspaceCommand: ProseCommand = chainCommands(
  gapCursorKey("before"),
  deleteBlockSelection,
  deleteLoneAtom,
  toggleBackspace,
  codeBackspace,
  headingToParagraph,
  outdentAtStart,
  leaveList,
  crossCode(-1),
  selectPreviousBlock,
  joinAbove,
);

/** Delete resolution chain. */
export const deleteCommand: ProseCommand = chainCommands(
  gapCursorKey("after"),
  deleteBlockSelection,
  deleteLoneAtom,
  crossCode(1),
  joinBelow,
);
