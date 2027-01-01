import { NodeSelection, type ProseNode, type Transaction } from "../../kernel/index.ts";

/** Select the node at `pos` (atoms and isolating containers). */
export function selectNode(tr: Transaction, pos: number): Transaction {
  return tr.setSelection(NodeSelection.create(tr.doc, pos));
}

/** True for blocks Backspace/Delete select instead of merging into: atoms and isolating containers. */
export function isSelectableBlock(node: ProseNode): boolean {
  return node.isAtom || node.type.spec.isolating === true;
}
