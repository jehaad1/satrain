import type { NodeType, ProseNode, Transaction } from "../../kernel/index.ts";
import { ITEM_OF, isLine, isList, joinAt, leaveItem } from "../../placement/join.ts";

/**
 * Every selected line becomes an item of this kind of list, and nothing else does: an item of another kind is parted
 * from its neighbors, whose lists stay as they are (EC-LST-04). When all of them are such items already, they stop being
 * items. `false`: there is no line a list could take.
 */
export function toggleList(tr: Transaction, type: NodeType): boolean {
  const { from, to } = tr.selection;
  const marks = tr.storedMarks;
  /** Each line: where it starts, and the item it is the first line of. */
  const lines: { readonly pos: number; readonly item: ProseNode | null }[] = [];
  let off = true;
  tr.doc.nodesBetween(from, to, (node, pos, parent, index) => {
    if (!node.isTextblock) return node.type.spec["tableRole"] === undefined || pos < from;
    if (!isLine(node)) return false;
    const list = parent && index === 0 && pos > 0 ? tr.doc.resolve(pos - 1).parent : null;
    const item = isList(list) ? parent : null;
    if (!item && !parent?.canReplaceWith(index, index + 1, type)) return false;
    if (list?.type !== type) off = false;
    lines.unshift({ pos, item });
    return false;
  });
  const paragraph = tr.doc.type.schema.nodes["paragraph"];
  if (lines.length === 0 || !paragraph) return false;
  for (const { pos, item } of lines) {
    if (off) leaveItem(tr, pos - 1);
    else if (!item) wrap(tr, pos, type, paragraph);
    else if (tr.doc.resolve(pos - 1).parent.type !== type) leaveItem(tr, pos - 1, type);
  }
  if (!tr.docChanged) return false;
  tr.setStoredMarks(marks);
  return true;
}

/** A line of the page becomes an item, in the list of its kind next to it if there is one. */
function wrap(tr: Transaction, pos: number, type: NodeType, paragraph: NodeType): void {
  const line = tr.doc.nodeAt(pos);
  if (!line) return;
  if (line.type !== paragraph) tr.setBlockType(pos, pos + line.nodeSize, paragraph, line.attrs);
  const range = tr.doc.resolve(pos + 1).blockRange();
  const kind = type.schema.nodes[ITEM_OF[type.name] ?? ""];
  if (!range || !kind) return;
  tr.wrap(range, [{ type }, { type: kind }]);
  joinAt(tr, range.end + 4);
  joinAt(tr, range.start);
}
