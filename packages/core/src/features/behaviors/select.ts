import { ANNOUNCE_META, CLOSE_AFTER_META } from "../../events/types.ts";
import { inOrder } from "../../internal/hold.ts";
import {
  BlockRangeSelection,
  closeHistory,
  collapseToText,
  Decoration,
  DecorationSet,
  type EditorState,
  NodeSelection,
  Plugin,
  PluginKey,
  type ProseCommand,
  type ProseNode,
  Selection,
  Slice,
  TextSelection,
  type Transaction,
} from "../../kernel/index.ts";
import { EXIT_CONTAINERS, LIST_ITEMS, LISTS } from "./helpers.ts";

/** A block a selection refers to: its position (before the node) and the depth of the container holding it. */
export interface BlockRef {
  readonly pos: number;
  readonly node: ProseNode;
  readonly containerDepth: number;
}

/** Is `node` a block that may be selected, moved or duplicated on its own (not a structural part)? */
export function isBlockLevel(node: ProseNode): boolean {
  return (
    LIST_ITEMS.has(node.type.name) || (node.type.spec.group ?? "").split(" ").includes("block")
  );
}

/** The block the selection head belongs to (list items move/select as a whole). */
export function currentBlock(state: { selection: Selection; doc: ProseNode }): BlockRef | null {
  const sel = state.selection;
  if (sel instanceof BlockRangeSelection) {
    const first = sel.blocks[0];
    return first ? { pos: first.pos, node: first.node, containerDepth: sel.$from.depth } : null;
  }
  if (sel instanceof NodeSelection)
    return { pos: sel.from, node: sel.node, containerDepth: sel.$from.depth };
  const $head = sel.$head;
  let depth = $head.depth;
  if (depth >= 2 && LIST_ITEMS.has($head.node(depth - 1).type.name)) depth -= 1;
  // Parts of a structure (toggle summary / body, columns) are not blocks of their own: select/move the whole.
  while (depth > 0 && !isBlockLevel($head.node(depth))) depth--;
  if (depth === 0) return null;
  return { pos: $head.before(depth), node: $head.node(depth), containerDepth: depth - 1 };
}

/** Select exactly one block (as a block range). */
export function selectBlocks(
  state: { doc: ProseNode },
  first: number,
  last: number = first,
  reverse = false,
): Selection {
  return BlockRangeSelection.ofBlocks(state.doc, first, last, reverse);
}

/**
 * A callout, a quote or an open toggle with one line in it is that line for the eye: the box is selected, not the line
 * in the box (EC-SEL-41).
 */
function wholeOf(state: { doc: ProseNode }, { pos, node }: BlockRef): number {
  let at = pos;
  for (;;) {
    const $at = state.doc.resolve(at);
    const { name } = $at.parent.type;
    if ($at.parent.childCount > 1) return at;
    if (name === "toggleContent" && node.content.size === 0) at = $at.before(-1);
    else if (EXIT_CONTAINERS.has(name)) at = $at.before();
    else return at;
  }
}

/** `Escape` ladder: caret → block → parent container → … → doc-level clears. */
export const selectBlockUp: ProseCommand = (state, dispatch) => {
  const sel = state.selection;
  if (sel instanceof BlockRangeSelection || sel instanceof NodeSelection) {
    let depth = sel.$from.depth;
    // Structural parts (toggle body, column…) are skipped: the next level up is the whole structure.
    while (depth > 0 && !isBlockLevel(sel.$from.node(depth))) depth--;
    if (depth === 0) {
      // Doc level: clear — the caret returns to the start of the first selected block.
      if (dispatch) {
        const first =
          sel instanceof BlockRangeSelection ? (sel.blocks[0]?.pos ?? sel.from) : sel.from;
        dispatch(state.tr.setSelection(Selection.near(state.doc.resolve(first + 1), 1)));
      }
      return true;
    }
    if (dispatch) {
      const containerPos = sel.$from.before(depth);
      dispatch(state.tr.setSelection(selectBlocks(state, containerPos)).scrollIntoView());
    }
    return true;
  }
  const block = currentBlock(state);
  if (!block) return false;
  if (dispatch)
    dispatch(state.tr.setSelection(selectBlocks(state, wholeOf(state, block))).scrollIntoView());
  return true;
};

/** After a structural edit: does the container at `pos` still satisfy its content expression? */
function parentStaysValid(tr: { doc: ProseNode }, pos: number): boolean {
  try {
    tr.doc.resolve(Math.min(pos, tr.doc.content.size)).parent.check();
    return true;
  } catch {
    return false;
  }
}

// module-state-ok: immutable lookup, never mutated
const OWN_LINE: ReadonlySet<string> = new Set([...LIST_ITEMS, "blockquote", "callout"]);

/**
 * The blocks a move acts on, the same ones the handle beside them stands for: the selected blocks, or the block at the
 * caret. The first line of an item, a quote or a callout is the whole of it, and a cell is its table.
 */
function movingSpan(state: EditorState): { from: number; to: number } | null {
  const sel = state.selection;
  const block = currentBlock(state);
  if (!block) return null;
  const several = sel instanceof BlockRangeSelection;
  const $at = state.doc.resolve(several ? sel.from : block.pos);
  for (let d = $at.depth; d > 0; d--)
    if ($at.node(d).type.name === "table") return { from: $at.before(d), to: $at.after(d) };
  if (several) return { from: sel.from, to: sel.to };
  if (block.node.isTextblock && $at.index() === 0 && OWN_LINE.has($at.parent.type.name))
    return { from: $at.before(), to: $at.after() };
  return { from: block.pos, to: block.pos + block.node.nodeSize };
}

/**
 * Move the current block / block selection up or down (one transaction, ids preserved). Past a plain neighbor it is done
 * here; through a list, out of a container and everything else a drag can do is one chunk with the drag's own rules,
 * loaded on first use.
 */
export function moveBlock(dir: -1 | 1): ProseCommand {
  return (state, dispatch, view) => {
    const span = movingSpan(state);
    if (!span) return false;
    if (!dispatch) return true;
    const { from, to } = span;
    const $edge = state.doc.resolve(dir === -1 ? from : to);
    const other = dir === -1 ? $edge.nodeBefore : $edge.nodeAfter;
    const parent = $edge.parent;
    const inItem = LIST_ITEMS.has(parent.type.name) && $edge.index() === (dir === -1 ? 1 : 0);
    if (!other || inItem || (LISTS.has(other.type.name) && !LISTS.has(parent.type.name))) {
      if (view)
        inOrder(view, import("../../placement/late.ts"), (m) => {
          const now = view.isDestroyed ? null : movingSpan(view.state);
          if (now) m.moveThrough(view.state, view.dispatch.bind(view), now, dir);
        });
      return true;
    }
    const tr = closeHistory(state.tr)
      .setMeta(CLOSE_AFTER_META, true)
      .delete(from, to)
      .insert(from + dir * other.nodeSize, state.doc.slice(from, to).content);
    const shift = dir * other.nodeSize;
    // The selection goes along. One that reaches outside the moved block (Shift-↑ then move) is clamped into it.
    const map = (p: number): number => Math.min(Math.max(p, from), to) + shift;
    const along = { map, mapResult: (p: number) => ({ pos: map(p), deleted: false }) };
    tr.setSelection(
      state.selection
        .getBookmark()
        .map(along as never)
        .resolve(tr.doc),
    ); // as-ok: the two members a bookmark reads
    tr.setMeta(ANNOUNCE_META, {
      key: "block.moved",
      params: {
        position: tr.doc.resolve(from + shift).index() + 1,
        count: parent.childCount,
      },
    });
    dispatch(tr.scrollIntoView());
    return true;
  };
}

/** `Mod-d`: duplicate the selected blocks (the copies get fresh ids from the id plugin) and select the copies. */
export const duplicateBlocks: ProseCommand = (state, dispatch) => {
  const sel = state.selection;
  const block = currentBlock(state);
  if (!block) return false;
  if (!dispatch) return true;
  const whole = sel instanceof BlockRangeSelection || sel instanceof NodeSelection;
  const from = whole ? sel.from : block.pos;
  const to = whole ? sel.to : from + block.node.nodeSize;
  const { content } = state.doc.slice(from, to);
  const tr = closeHistory(state.tr).setMeta(CLOSE_AFTER_META, true).insert(to, content);
  if (!parentStaysValid(tr, to)) return true;
  const last = to + content.size - (content.lastChild?.nodeSize ?? 0);
  dispatch(tr.setSelection(selectBlocks(tr, to, last)).scrollIntoView());
  return true;
};

/**
 * Where typed text goes when whole blocks are selected, so that it never takes their place: into the first of several
 * (EC-SEL-11), into the caption of a picture, and for a block without text of its own into a new line under it
 * (EC-SEL-40). `null`: the selection is not of blocks.
 */
function caretForText(state: EditorState): Transaction | null {
  const sel = state.selection;
  const { tr } = state;
  if (sel instanceof BlockRangeSelection) return tr.setSelection(collapseToText(state, sel, true));
  if (!(sel instanceof NodeSelection) || !sel.node.isBlock) return null;
  if (sel.node.isTextblock) return tr.setSelection(TextSelection.create(tr.doc, sel.to - 1));
  const line = state.schema.nodes["paragraph"]?.create();
  const { $to } = sel;
  if (!line || !$to.parent.canReplaceWith($to.index(), $to.index(), line.type)) return null;
  return tr.insert(sel.to, line).setSelection(TextSelection.create(tr.doc, sel.to + 1));
}

/** Selected blocks get a class (the native selection is hidden for block ranges); text typed over them collapses first. */
export function blockSelectionPlugin(): Plugin {
  return new Plugin({
    key: new PluginKey("satrainBlockSelection"),
    props: {
      decorations(state) {
        const sel = state.selection;
        if (!(sel instanceof BlockRangeSelection)) return null;
        return DecorationSet.create(
          state.doc,
          sel.blocks.map((b) =>
            Decoration.node(b.pos, b.pos + b.node.nodeSize, {
              class: "satrain-block-selected",
            }),
          ),
        );
      },
      // The browser keeps a text selection of its own under the blocks, and reports it again when it repaints or the
      // window comes back: that is not a person selecting text (EC-SEL-24).
      createSelectionBetween(view, $anchor, $head) {
        const sel = view.state.selection;
        if (!(sel instanceof BlockRangeSelection)) return null;
        const own = TextSelection.between(sel.$from, sel.$to);
        const read = TextSelection.between($anchor.min($head), $anchor.max($head));
        return own.eq(read) ? sel : null;
      },
      // EC-SEL-29: a browser gives a finger no caret in a block that is selected (it could be dragged): give it here.
      handleClick(view, pos, event) {
        const { selection, doc } = view.state;
        const block =
          selection instanceof NodeSelection || selection instanceof BlockRangeSelection;
        if (!block || pos <= selection.from || pos >= selection.to) return false;
        if (!doc.resolve(pos).parent.isTextblock) return false;
        if (event.button !== 0 || event.shiftKey || event.metaKey || event.ctrlKey) return false;
        view.dispatch(view.state.tr.setSelection(TextSelection.near(doc.resolve(pos))));
        return true;
      },
      // EC-SEL-11: typing with blocks selected continues in the first block (never replaces them silently).
      handleTextInput(view, _from, _to, text) {
        const tr = caretForText(view.state);
        if (!tr) return false;
        view.dispatch(tr.insertText(text).scrollIntoView());
        return true;
      },
      handleDOMEvents: {
        // Letters that are composed go to the caret the browser has: it stands there before the first one.
        compositionstart(view) {
          const tr = caretForText(view.state);
          if (tr) view.dispatch(tr);
          return false;
        },
      },
    },
  });
}

export { Slice };
