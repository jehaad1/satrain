import {
  Fragment,
  NodeSelection,
  type ProseCommand,
  type ProseNode,
  type Selection,
  Slice,
  TextSelection,
  type Transaction,
} from "../../kernel/index.ts";
import { enter, placement } from "./insert-block.ts";

// Apart from `insertBlock`, which every editor carries: these come with the paste and upload code that needs them.

/**
 * The selection that stands for a point in the document: the block that starts there (between two blocks of the page, or
 * a block without text), everywhere else the caret in the nearest text.
 */
export function selectionAt(doc: ProseNode, pos: number): Selection {
  const node = doc.nodeAt(pos);
  const $pos = doc.resolve(pos);
  return node?.isBlock && (node.isAtom || $pos.depth === 0)
    ? NodeSelection.create(doc, pos)
    : TextSelection.near($pos);
}

/** How {@link insertBlocks} puts them in. */
export interface InsertHow {
  readonly before?: boolean;
  /** Pointed at and let go: whoever drops a picture does not write on, so it is selected and brings no line (EC-DND-07). */
  readonly dropped?: boolean;
}

/**
 * Insert several blocks (in order) where {@link insertBlock} would put the first, as ONE transaction: the batch
 * insertion of dropped/pasted files (EC-MED-01). The caret lands after the last block. `before`: in front of the block
 * at the selection (a file dropped on its upper half, EC-DND-07).
 */
export function insertBlocks(nodes: readonly ProseNode[], how: InsertHow = {}): ProseCommand {
  return (state, dispatch) => {
    const { tr } = state; // the place may have to be made first (a list opened for the block)
    if (!addBlocks(tr, nodes, how)) return false;
    dispatch?.(tr.scrollIntoView());
    return true;
  };
}

/** {@link insertBlocks} as part of a transaction that does more. `false` when no place takes them. */
export function addBlocks(
  tr: Transaction,
  nodes: readonly ProseNode[],
  { before = false, dropped = false }: InsertHow = {},
): boolean {
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  const where = first && placement(tr, first.type, before);
  if (!where || !last) return false;
  const fragment = Fragment.from(nodes);
  tr.replace(where.pos, where.pos + where.replace, new Slice(fragment, 0, 0));
  const at = where.pos + fragment.size - last.nodeSize;
  if (dropped && (last.isAtom || last.type.spec.isolating))
    tr.setSelection(NodeSelection.create(tr.doc, at));
  else enter(tr, at, last);
  return true;
}
