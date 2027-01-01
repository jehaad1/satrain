import {
  Fragment,
  type NodeType,
  type ProseNode,
  ReplaceAroundStep,
  Slice,
  type Transaction,
} from "../kernel/index.ts";

/** The kinds of list and the item each of them holds. */
// module-state-ok: immutable schema vocabulary
export const ITEM_OF: Readonly<Record<string, string>> = {
  bulletList: "listItem",
  orderedList: "listItem",
  taskList: "taskItem",
};

/** @internal */
export const isList = (node: ProseNode | null | undefined): node is ProseNode =>
  node != null && node.type.name in ITEM_OF;

/**
 * A text block that is a line of the page. The words under a picture, a video or an embed are not: they belong to it, and
 * made into another kind of block they would leave nothing of it (EC-MED-59).
 *
 * @internal
 */
export const isLine = (node: ProseNode | null | undefined): boolean =>
  node?.isTextblock === true && node.type.spec.isolating !== true;

/**
 * Two halves of one list, or two lists of one kind that nothing separates anymore, become one.
 *
 * @internal
 */
export function joinAt(tr: Transaction, pos: number): void {
  const $pos = tr.doc.resolve(pos);
  const before = $pos.nodeBefore;
  if (isList(before) && $pos.nodeAfter?.type === before.type) tr.join(pos);
}

/**
 * The attributes of the second half of a split list with `index` items above it: it goes on counting.
 *
 * @internal
 */
export function restOf(list: ProseNode, index: number): Record<string, unknown> {
  const start = list.attrs["start"];
  return {
    ...list.attrs,
    id: null,
    ...(typeof start === "number" ? { start: start + index } : {}),
  };
}

/** The attributes of a node that another type knows too (its id, colors, direction). */
const shared = (node: ProseNode, type: NodeType): Record<string, unknown> =>
  Object.fromEntries(Object.entries(node.attrs).filter(([key]) => key in (type.spec.attrs ?? {})));

/**
 * The item at `pos` leaves its list, which goes on below it. What is in it stands where the item stood, or, with
 * `into`, is an item of a list of that kind there. Everything in it stays the same nodes, so carets and ids stay too.
 * Returns where its first line is now, or `null` when it stays: something in it (a toggle, in a cell) may not stand there.
 *
 * @internal
 */
export function leaveItem(tr: Transaction, pos: number, into?: NodeType): number | null {
  const $pos = tr.doc.resolve(pos);
  const list = $pos.parent;
  const item = $pos.nodeAfter;
  if (!item || !isList(list)) return pos;
  const index = $pos.index();
  const place = $pos.index(-1);
  if (!into && !$pos.node(-1).canReplace(place, place, item.content)) return null;
  const first = index === 0 ? 1 : 0;
  const last = index === list.childCount - 1 ? 1 : 0;
  const kind = into?.schema.nodes[ITEM_OF[into.name] ?? ""];
  const nodes = [
    ...(first ? [] : [list.type.create(list.attrs)]),
    ...(into && kind ? [into.create(null, kind.create(shared(item, kind)))] : []),
    ...(last ? [] : [list.type.create(restOf(list, index))]),
  ];
  const end = pos + item.nodeSize;
  const depth = into ? 2 : 0;
  tr.step(
    new ReplaceAroundStep(
      pos - first,
      end + last,
      pos + 1,
      end - 1,
      new Slice(Fragment.from(nodes), 1 - first, 1 - last),
      1 - first + depth,
    ),
  );
  const at = pos + 1 - 2 * first + depth;
  // Its colors go with its words.
  if (!into)
    for (const key of ["textColor", "backgroundColor"])
      if (item.attrs[key]) tr.setNodeAttribute(at, key, item.attrs[key]);
  // Its own sub-items go on in the list below it; a list of the new kind next to it takes it in.
  joinAt(tr, at + item.content.size + depth);
  if (!into) return at;
  const before = tr.steps.length;
  joinAt(tr, at - 2);
  return tr.mapping.slice(before).map(at);
}

/**
 * A place for a block between two items: the list ends at `pos` (between two of its items) and goes on after it.
 * Returns where the block can go.
 *
 * @internal
 */
export function openList(tr: Transaction, pos: number): number {
  const $pos = tr.doc.resolve(pos);
  const list = $pos.parent;
  const index = $pos.index();
  if (index === 0) return $pos.before();
  if (index === list.childCount) return $pos.after();
  tr.split(pos, 1, [{ type: list.type, attrs: restOf(list, index) }]);
  return pos + 1;
}
