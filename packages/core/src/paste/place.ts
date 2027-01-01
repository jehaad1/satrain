import {
  Fragment,
  type NodeType,
  type ProseNode,
  type ResolvedPos,
  Selection,
  Slice,
  TextSelection,
  type Transaction,
} from "../kernel/index.ts";
import { ITEM_OF, isList, joinAt, openList } from "../placement/join.ts";
import { isItem } from "../placement/land.ts";

/**
 * Where pasted content goes. ProseMirror fits a slice where the schema lets it, which is not always what a person means:
 * a toggle pasted in a table cell cut the table in two, tasks pasted in a bullet went under it. The rules are those of a
 * drop and of the `/` menu.
 */

/** Blocks that never stand under an item: a line is an item of its own, the others part the list. */
// module-state-ok: immutable schema vocabulary
const BESIDE: ReadonlySet<string> = new Set([
  "paragraph",
  "heading",
  "columns",
  "divider",
  "pageBreak",
  "toc",
]);

const childrenOf = (content: Fragment): ProseNode[] => {
  const out: ProseNode[] = [];
  content.forEach((n) => void out.push(n));
  return out;
};

// module-state-ok: immutable schema vocabulary
const CELLS: ReadonlySet<string> = new Set(["cell", "header_cell"]);
/** How deep the table cell around this place is; 0: none. */
export const cellDepth = ($at: ResolvedPos): number => {
  for (let d = $at.depth; d > 0; d--)
    if (CELLS.has(String($at.node(d).type.spec["tableRole"]))) return d;
  return 0;
};

/** The same words in blocks this cell can hold: a toggle's title and lines, the text of a table inside it. */
export function forCell(cell: ProseNode, nodes: readonly ProseNode[]): ProseNode[] {
  const line = cell.type.schema.nodes["paragraph"];
  return nodes.flatMap((node) => {
    if (cell.type.contentMatch.matchType(node.type)) return [node];
    if (node.isTextblock && line) return [line.create(null, node.content)];
    return forCell(cell, childrenOf(node.content));
  });
}

/** One copied cell is its words: in a table always, elsewhere unless the whole table was copied as a block. */
function words(slice: Slice, inCell: boolean): Slice {
  let node = slice.content.childCount === 1 ? slice.content.firstChild : null;
  if (!node?.type.spec["tableRole"] || (slice.openStart === 0 && !inCell)) return slice;
  while (node && !CELLS.has(String(node.type.spec["tableRole"])))
    node = node.childCount === 1 ? node.firstChild : null;
  if (!node) return slice;
  const open = (block: ProseNode | null): number => (block?.isTextblock ? 1 : 0);
  return new Slice(node.content, open(node.firstChild), open(node.lastChild));
}

/** A slice for this place: blocks a cell cannot hold are taken apart, a callout pasted inside a callout is its lines. */
export function fitted($at: ResolvedPos, slice: Slice): Slice {
  const depth = cellDepth($at);
  const nodes = childrenOf(slice.content);
  if (depth > 0) {
    const cell = $at.node(depth);
    if (nodes.some((n) => !n.isInline && !cell.type.contentMatch.matchType(n.type)))
      return new Slice(Fragment.from(forCell(cell, nodes)), 0, 0);
  }
  const only = nodes.length === 1 ? nodes[0] : undefined;
  const holder = $at.depth > 1 ? $at.node(-1) : null;
  const same =
    only &&
    holder &&
    only.type === holder.type &&
    !["listItem", "taskItem"].includes(only.type.name);
  if (same && slice.openStart > 1 && slice.openEnd > 1)
    return new Slice(only.content, slice.openStart - 1, slice.openEnd - 1);
  return slice;
}

/** What is pasted, taken apart for a list: the words for the line at the caret, and the blocks that follow. */
interface Parts {
  readonly inline: Fragment | null;
  readonly under: Fragment;
  readonly rest: readonly ProseNode[];
}

function partsOf(slice: Slice, blank: boolean, home: NodeType): Parts {
  const nodes = childrenOf(slice.content);
  const [first, ...rest] = nodes;
  const none = { inline: null, under: Fragment.empty, rest: nodes };
  if (!first) return none;
  if (first.isTextblock)
    return slice.openStart > 0 || (blank && first.type.name === "paragraph")
      ? { inline: first.content, under: Fragment.empty, rest }
      : none;
  // Lines selected inside a quote or a callout: the lines.
  const { content } = first;
  if (!(first.type.name in ITEM_OF))
    return nodes.length === 1 && slice.openStart > 1 && slice.openEnd > 1 && !blank
      ? partsOf(new Slice(content, slice.openStart - 1, slice.openEnd - 1), blank, home)
      : none;
  // Into an empty item of another kind the items come as they are.
  if (slice.openStart < 3 || (blank && first.type !== home)) return none;
  const item = first.child(0);
  const more = first.childCount > 1 ? [first.cut(item.nodeSize)] : [];
  return {
    inline: item.firstChild?.content ?? Fragment.empty,
    under: item.content.cut(item.firstChild?.nodeSize ?? 0),
    rest: [...more, ...rest],
  };
}

/** The blocks as they stand between or below the items of `home`: a line of text is an item, a table belongs to one. */
function asItems(nodes: readonly ProseNode[], home: ProseNode): ProseNode[] {
  const kind = home.type.schema.nodes[ITEM_OF[home.type.name] ?? ""];
  if (!kind) return [];
  return oneList(
    nodes.map((node) =>
      node.type.name === "paragraph" ? home.type.create(null, kind.create(null, node)) : node,
    ),
  );
}

/** Neighbors that are lists of one kind are one list. Built in one go: a paste can hold thousands of them. */
function oneList(nodes: readonly ProseNode[]): ProseNode[] {
  const out: ProseNode[] = [];
  for (let i = 0; i < nodes.length; ) {
    const first = nodes[i];
    if (!first) break;
    const items = [...first.content.content];
    let next = nodes[++i];
    if (isList(first))
      for (; next?.type === first.type; next = nodes[++i])
        for (const item of next.content.content) items.push(item); // no spread: too many for one call
    out.push(items.length > first.childCount ? first.copy(Fragment.from(items)) : first);
  }
  return out;
}

/** The caret after what was pasted: at the end of its last line, or on the line below a block without one. */
function caretAfter(tr: Transaction, end: number): void {
  let $end = tr.doc.resolve(end);
  while ($end.nodeBefore && !$end.nodeBefore.isLeaf && isOpen($end.nodeBefore))
    $end = tr.doc.resolve($end.pos - 1);
  tr.setSelection(
    $end.parent.isTextblock ? TextSelection.create(tr.doc, $end.pos) : Selection.near($end, 1),
  );
}

const isOpen = (node: ProseNode): boolean =>
  !node.type.spec.isolating && node.type.name !== "toggle";

/**
 * Paste into the first line of a list item. Lines and items become items beside it, items of another kind stay what
 * they are, a block goes under the item, and one across the page parts the list. An empty item gives its place away.
 * `false`: there is nothing here ProseMirror would not do as well.
 */
function pasteInItem(tr: Transaction, slice: Slice): boolean {
  const { $from } = tr.selection;
  if (!tr.selection.empty || $from.depth < 3 || $from.index(-1) > 0 || !isItem($from.node(-1)))
    return false;
  const item = $from.node(-1);
  const list = $from.node(-2);
  if (!isList(list) || slice.content.firstChild?.isInline) return false;
  const blank = $from.parent.content.size === 0 && item.childCount === 1;
  const { inline, under, rest } = partsOf(slice, blank, list.type);
  if (rest.length === 0) return false;
  const tail = $from.parent.content.size > $from.parentOffset || item.childCount > 1;
  // One block in the middle of an item: it stands under the words before it, as from the `/` menu.
  if (!inline && !blank && rest.every((n) => !(n.type.name in ITEM_OF) && !BESIDE.has(n.type.name)))
    return false;
  if (inline) tr.insert($from.pos, inline);
  const caret = $from.pos + (inline?.size ?? 0);
  if (tail) tr.split(caret, 2, [{ type: item.type, attrs: {} }]);
  const lineEnd = caret + 1;
  if (under.size > 0) tr.insert(lineEnd, under);
  const after = lineEnd + under.size + 1; // between this item and the next one
  let blocks = asItems(rest, list);
  // The last line pasted goes on with the words after the caret.
  const last = blocks.at(-1);
  let goesOn: Fragment | null = null;
  if (tail && inline && last?.type === list.type && last.lastChild?.childCount === 1) {
    goesOn = last.lastChild.firstChild?.content ?? null;
    const kept = last.content.cut(0, last.content.size - last.lastChild.nodeSize);
    blocks = [...blocks.slice(0, -1), ...(kept.size > 0 ? [last.copy(kept)] : [])];
  }
  if (goesOn) tr.insert(after + 2, goesOn);
  const steps = tr.steps.length;
  const end = between(tr, after, blocks, list.type);
  if (goesOn) {
    const at = tr.mapping.slice(steps).map(after + 2 + goesOn.size);
    tr.setSelection(TextSelection.create(tr.doc, at));
  } else caretAfter(tr, end);
  if (blank && !inline) giveUp(tr, $from.before(-1), item.nodeSize);
  return true;
}

/** Put blocks between two items: into the list when all are its own kind, else the list is parted. Gives their end. */
function between(
  tr: Transaction,
  pos: number,
  blocks: readonly ProseNode[],
  home: NodeType,
): number {
  if (blocks.length === 0) return pos;
  if (blocks.every((b) => b.type === home)) {
    const items = Fragment.from(blocks.flatMap((b) => b.content.content));
    tr.insert(pos, items);
    return pos + items.size;
  }
  const at = openList(tr, pos);
  const content = Fragment.from(blocks);
  tr.insert(at, content);
  const steps = tr.steps.length;
  joinAt(tr, at + content.size);
  joinAt(tr, at);
  return tr.mapping.slice(steps).map(at + content.size, -1);
}

/** The empty item the paste took the place of goes; with it its list, when it held nothing else. */
function giveUp(tr: Transaction, item: number, size: number): void {
  const $item = tr.doc.resolve(item);
  const alone = $item.parent.childCount === 1;
  const from = alone ? $item.before() : item;
  const to = alone ? $item.after() : item + size;
  tr.delete(from, to);
  joinAt(tr, from);
}

/** Paste `slice` over the selection. */
export function placeSlice(tr: Transaction, slice: Slice): void {
  if (tr.selection instanceof TextSelection && !tr.selection.empty && breaksLine(slice))
    tr.deleteSelection();
  const { $from: $at } = tr.selection;
  const fit = fitted($at, closed(words(slice, cellDepth($at) > 0)));
  if (pasteInItem(tr, fit)) return;
  const { from, $from } = tr.selection;
  const steps = tr.steps.length;
  tr.replaceSelection(fit);
  const $end = endOfInsertion(tr, steps);
  const joins = tr.steps.length;
  if ($end && $from.depth > 0) joinLists(tr, from, $end.pos, $from.depth - 1);
  const last = fit.content.lastChild;
  if (!last || last.isInline || (fit.openEnd > 0 && endsInText(last, fit.openEnd)) || !isOpen(last))
    return;
  // A closed block with words at its end: the caret goes there, not to the line below.
  if ($end?.nodeBefore?.type === last.type)
    caretAfter(tr, tr.mapping.slice(joins).map($end.pos, -1));
}

/**
 * Lists of one kind that meet where the paste begins and ends become one: with the list above and below, and the rest
 * of a list whose first line went on with the text before it (its sub-items stand first then).
 */
function joinLists(tr: Transaction, from: number, to: number, depth: number): void {
  const $from = tr.doc.resolve(from);
  const $to = tr.doc.resolve(to);
  if ($from.depth <= depth) return;
  const second = $from.after(depth + 1);
  const third = second + (tr.doc.nodeAt(second)?.nodeSize ?? 0);
  // At the end of a quote the change can reach past the quote.
  const inside = Math.min(to, $from.end(depth));
  const end = $to.depth > depth && to === inside ? $to.after(depth + 1) : inside;
  const seams = new Set([end, third, second, $from.before(depth + 1)]);
  for (const at of [...seams].sort((x, y) => y - x)) if (at <= inside || at === end) joinAt(tr, at);
}

/** Nothing outside a table or a toggle goes on with the text inside it: such an end of the slice is closed. */
function closed(slice: Slice): Slice {
  const open = (side: "firstChild" | "lastChild", most: number): number => {
    let node = slice.content[side];
    for (let depth = 0; depth < most; depth++) {
      if (!node || !isOpen(node)) return depth;
      node = node[side];
    }
    return most;
  };
  return new Slice(
    Fragment.from(oneList(slice.content.content)),
    open("firstChild", slice.openStart),
    open("lastChild", slice.openEnd),
  );
}

/** The place right after what the steps from `first` on put in (before the rest of a line they cut in two). */
function endOfInsertion(tr: Transaction, first: number): ResolvedPos | null {
  let end = -1;
  for (const map of tr.mapping.maps.slice(first)) {
    end = map.map(end);
    map.forEach((_from, _to, _start, stop) => {
      end = Math.max(end, stop);
    });
  }
  if (end < 0) return null;
  let $end = tr.doc.resolve(end);
  while ($end.depth > 0 && !$end.nodeBefore) $end = tr.doc.resolve($end.before());
  return $end;
}

/** Whether the slice is open down to its last line, which then went on with the text after the caret. */
const endsInText = (node: ProseNode | null, open: number): boolean =>
  node?.isTextblock === true || (open > 1 && endsInText(node?.lastChild ?? null, open - 1));

const breaksLine = (slice: Slice): boolean =>
  slice.content.childCount > 1 || slice.content.firstChild?.isTextblock === false;
