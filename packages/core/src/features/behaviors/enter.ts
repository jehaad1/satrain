import {
  canSplit,
  chainCommands,
  closeHistory,
  type EditorState,
  type ProseCommand,
  TextSelection,
} from "../../kernel/index.ts";
import {
  type BehaviorOptions,
  continuingMarks,
  depthOf,
  EXIT_CONTAINERS,
  inheritedAttrs,
  LIST_ITEMS,
  TEXT_BLOCKS,
} from "./helpers.ts";

/** Is `Enter` here one of `rareEnter`? */
export function isRareEnter({ selection: { $from } }: EditorState): boolean {
  const { parent } = $from;
  const holder = $from.node(-1);
  return (
    parent.type.name === "codeBlock" ||
    parent.type.spec.isolating === true ||
    (parent.content.size === 0
      ? EXIT_CONTAINERS.has(holder?.type.name) || LIST_ITEMS.has($from.node(-3)?.type.name)
      : LIST_ITEMS.has(holder?.type.name) && holder.childCount > 1)
  );
}

const FENCE = /^```([A-Za-z0-9_+#.-]*)$/;

/** Enter behind a fence and its language (```` ```ts ````) opens the code block, as a space does (EC-INP-34). */
const fenceEnter: ProseCommand = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const { parent } = $from;
  const type = state.schema.nodes["codeBlock"];
  if (!type || !empty || parent.type.name !== "paragraph") return false;
  if ($from.parentOffset !== parent.content.size || parent.childCount !== 1) return false;
  const fence = FENCE.exec(parent.textContent);
  if (!fence || !$from.node(-1).canReplaceWith($from.index(-1), $from.indexAfter(-1), type))
    return false;
  if (dispatch) {
    const start = $from.start();
    const tr = closeHistory(state.tr).delete(start, $from.end());
    dispatch(tr.setBlockType(start, start, type, { language: fence[1] || null }).scrollIntoView());
  }
  return true;
};

/** `Enter` in paragraphs and headings. */
function textblockEnter(opts: BehaviorOptions): ProseCommand {
  return (state, dispatch) => {
    const { $from } = state.selection;
    const node = $from.parent;
    if (!TEXT_BLOCKS.has(node.type.name)) return false;
    // Lists own their Enter (split / lift / outdent), but not over a range that leaves the block (EC-LST-14).
    if (
      $from.sameParent(state.selection.$to) &&
      depthOf($from, (n) => LIST_ITEMS.has(n.type.name)) >= 0
    )
      return false;
    if (!dispatch) return true;
    const tr = state.tr;
    if (!state.selection.empty) tr.deleteSelection();
    const $pos = tr.selection.$from;
    const block = $pos.parent;
    const atStart = $pos.parentOffset === 0;
    const atEnd = $pos.parentOffset === block.content.size;
    const paragraph = state.schema.nodes["paragraph"];
    if (!paragraph) return false;
    const attrs = inheritedAttrs(block, paragraph, opts.inheritBlockColors);
    const item = LIST_ITEMS.has($pos.node(-1).type.name); // what the range left is split into two items
    if (atStart && block.content.size > 0 && !item) {
      // Empty paragraph ABOVE; the caret stays in the original block.
      tr.insert($pos.before(), paragraph.create(attrs));
      dispatch(tr.scrollIntoView());
      return true;
    }
    const keepHeading = block.type.name === "heading" && !atEnd && opts.headingSplit === "same";
    const nextType = keepHeading ? block.type : paragraph;
    const nextAttrs = keepHeading ? { ...block.attrs, id: null } : attrs;
    const marks = continuingMarks($pos, state);
    const types = [{ type: nextType, attrs: nextAttrs }];
    if (item) types.unshift({ type: $pos.node(-1).type, attrs: {} });
    // Single-block documents (the `inline` preset) cannot split: Enter is consumed, never an error.
    if (!canSplit(tr.doc, $pos.pos, types.length, types)) return true;
    tr.split($pos.pos, types.length, types);
    tr.setSelection(TextSelection.create(tr.doc, $pos.pos + 2 * types.length));
    if (marks.length > 0) tr.ensureMarks(marks);
    dispatch(tr.scrollIntoView());
    return true;
  };
}

/**
 * The `Enter` resolution chain for Satrain's behaviors (before the engine's defaults). `toggle`: in a toggle; `rare`: in
 * code, in a caption, out of a quote ({@link rareEnter}).
 */
export function enterCommand(
  opts: BehaviorOptions,
  toggle: ProseCommand,
  rare: ProseCommand,
): ProseCommand {
  return chainCommands(toggle, rare, fenceEnter, textblockEnter(opts));
}
