import {
  NodeSelection,
  type ProseCommand,
  type ProseNode,
  Selection,
  TextSelection,
  type Transaction,
} from "../../kernel/index.ts";
import { isList, leaveItem, openList } from "../../placement/join.ts";
import { LIST_ITEMS } from "./helpers.ts";
import { currentBlock } from "./select.ts";

/** Lines across the page: in a list they stand between two items, not under one. */
// module-state-ok: immutable schema vocabulary
const ACROSS: ReadonlySet<string> = new Set(["columns", "divider", "pageBreak", "toc"]);

/** Columns inside a column would be too narrow to read. */
const takes = (parent: ProseNode, from: number, to: number, type: ProseNode["type"]): boolean =>
  !(type.name === "columns" && parent.type.name === "column") &&
  parent.canReplaceWith(from, to, type);

/** The item one of whose own lines the caret is in: where it starts. */
function itemOfLine(selection: Selection): number | null {
  const { $from } = selection;
  return selection instanceof TextSelection &&
    $from.depth > 1 &&
    LIST_ITEMS.has($from.node(-1).type.name)
    ? $from.before(-1)
    : null;
}

/**
 * The place of a block chosen in a line of an item. An empty item gives it its place (EC-LST-15): `line` is where its
 * line stands then; an empty line further down makes way. Under the text of an item it belongs to the item, or parts
 * the list when it goes across the page (EC-LST-17).
 */
function placeInItem(
  tr: Transaction,
  type: ProseNode["type"],
  before: boolean,
): { line?: { pos: number; node: ProseNode }; at?: { pos: number; replace: number } } | null {
  const item = itemOfLine(tr.selection);
  if (item === null) return null;
  const { $from } = tr.selection;
  const nth = $from.index(-1);
  const blank = $from.parent.content.size === 0;
  if (blank && nth === 0) {
    const pos = leaveItem(tr, item);
    return pos === null ? null : { line: { pos, node: $from.parent } };
  }
  if ((!before || nth > 0) && !ACROSS.has(type.name)) {
    const place = before || blank ? nth : nth + 1;
    if (takes($from.node(-1), place, blank ? nth + 1 : place, type))
      return {
        at: {
          pos: before || blank ? $from.before() : $from.after(),
          replace: blank ? $from.parent.nodeSize : 0,
        },
      };
  }
  const index = $from.index(-3);
  if (!takes($from.node(-3), index, index, type)) return null;
  return { at: { pos: openList(tr, before ? item : $from.after(-1)), replace: 0 } };
}

/**
 * Where the block goes: the container (and index) that accepts it, nearest to the selection. A list is opened for it in
 * `tr` where it has to be. `before`: in front of the block at the selection instead of after it; a container it has to
 * leave is left on that side only from its first child.
 */
export function placement(
  tr: Transaction,
  type: ProseNode["type"],
  inFront = false,
): { pos: number; replace: number } | null {
  const inItem = placeInItem(tr, type, inFront);
  if (inItem?.at) return inItem.at;
  const block = inItem?.line ?? currentBlock(tr);
  let before = inFront;
  if (!block) return null;
  let { pos } = block;
  let size = block.node.nodeSize;
  let blank =
    block.node.isTextblock && block.node.content.size === 0 && block.node.type.name === "paragraph";
  // Climb until the container accepts the new block.
  for (;;) {
    const $pos = tr.doc.resolve(pos);
    const parent = $pos.parent;
    const index = $pos.index();
    if (before && !blank && takes(parent, index, index, type)) return { pos, replace: 0 };
    if (blank ? takes(parent, index, index + 1, type) : takes(parent, index + 1, index + 1, type))
      return { pos: blank ? pos : pos + size, replace: blank ? size : 0 };
    if ($pos.depth === 0) return null;
    before &&= index === 0;
    pos = $pos.before();
    size = parent.nodeSize;
    blank = false;
  }
}

/** Can the text go on in `node` without going into words that are there? An empty line. */
const isEmptyLine = (node: ProseNode | null): boolean =>
  node?.type.name === "paragraph" && node.content.size === 0;

/**
 * Put the caret in the new block: inside its first text position, or under an atom or a picture, in a line that is
 * empty: whoever adds a picture goes on writing under it, not in its caption and not at the start of the heading below
 * (EC-MED-46). A line across the page only parts what is there, so it brings no line of its own.
 */
export function enter(tr: Transaction, pos: number, node: ProseNode): void {
  if (node.isAtom || (node.isTextblock && node.type.spec.isolating)) {
    const after = pos + node.nodeSize;
    const $after = tr.doc.resolve(after);
    const next = $after.nodeAfter;
    if (!next || !(ACROSS.has(node.type.name) || isEmptyLine(next))) {
      const paragraph = tr.doc.type.schema.nodes["paragraph"]?.createAndFill();
      if (paragraph && $after.parent.canReplaceWith($after.index(), $after.index(), paragraph.type))
        tr.insert(after, paragraph);
    }
    const below = tr.doc.nodeAt(after);
    if ((below?.isTextblock && !below.type.spec.isolating) || isList(below))
      // the text that goes on below: a line, or the first item of a list
      tr.setSelection(Selection.near(tr.doc.resolve(after + 1), 1));
    else tr.setSelection(NodeSelection.create(tr.doc, pos));
    return;
  }
  tr.setSelection(Selection.near(tr.doc.resolve(pos + 1), 1));
}

/** Put a block that is made already where the caret is: in place of its empty line, or after its block. */
export function insertNode(node: ProseNode): ProseCommand {
  return (state, dispatch) => {
    const tr = state.tr;
    const where = placement(tr, node.type);
    if (!where) return false;
    if (dispatch) {
      if (where.replace > 0) tr.replaceWith(where.pos, where.pos + where.replace, node);
      else tr.insert(where.pos, node);
      enter(tr, where.pos, node);
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

/**
 * `insertBlock(type, attrs?)`: replace the empty paragraph at the caret (or insert after the current block) with a
 * new block, filling required content. The basis of the slash menu and block insertion from the API.
 */
export function insertBlock(
  typeName: string,
  attrs?: Readonly<Record<string, unknown>>,
): ProseCommand {
  return (state, dispatch) => {
    const type = state.schema.nodes[typeName];
    const node = type?.isBlock ? type.createAndFill(attrs ? { ...attrs } : null) : null;
    return node ? insertNode(node)(state, dispatch) : false;
  };
}
/**
 * Every item whose own line is selected stops being an item, so its line can become another kind of block. A quote
 * around the list is taken off as a quote: then the items stay. `false`: no item to leave.
 */
export function leaveItems(tr: Transaction, command: string): boolean {
  const { from, to, $from } = tr.selection;
  if (command.endsWith("Blockquote"))
    for (let d = $from.depth; d > 0; d--)
      if ($from.node(d).type.name === "blockquote") return false;
  const items: number[] = [];
  tr.doc.nodesBetween(from, to, (node, pos, parent, index) => {
    if (node.isTextblock && index === 0 && parent && LIST_ITEMS.has(parent.type.name))
      items.unshift(pos - 1);
    return !node.isTextblock;
  });
  return items.map((pos) => leaveItem(tr, pos)).some((at) => at !== null);
}
