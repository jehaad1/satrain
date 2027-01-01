import {
  Fragment,
  GapCursor,
  type NodeType,
  type ProseNode,
  ReplaceAroundStep,
  ReplaceStep,
  type ResolvedPos,
  Selection,
  Slice,
  type Transaction,
} from "../kernel/index.ts";
import { ITEM_OF, isLine, isList, joinAt, restOf } from "./join.ts";

/**
 * Where moved blocks land, and how the page makes room for them.
 *
 * The question is never "does the schema take this node here?" but "what did the person mean?": a table let go between
 * two list items means the list goes on around the table, an item let go outside a list means a list of its own, and
 * a block taken out from between two halves of a list means one list again. A drag, the move keys and the block menu
 * all go through here, so they cannot disagree.
 */

/** The blocks that move: neighbors in one container, as a document range. */
export interface BlockSpan {
  readonly from: number;
  readonly to: number;
}

/** A place the blocks can go to. */
export interface Landing {
  /** Where they are inserted. */
  readonly pos: number;
  /** The list at `pos` is cut in two around them. */
  readonly split: boolean;
  /** Items outside a list start one of this type. */
  readonly wrap: string | null;
  /** They are already there: nothing would change. */
  readonly noop: boolean;
}

/** @internal */
export const isItem = (node: ProseNode | null | undefined): node is ProseNode =>
  node != null && (node.type.name === "listItem" || node.type.name === "taskItem");
const isCell = (node: ProseNode): boolean =>
  node.type.name === "tableCell" || node.type.name === "tableHeader";

const childrenOf = (doc: ProseNode, span: BlockSpan): ProseNode[] => {
  const out: ProseNode[] = [];
  doc.slice(span.from, span.to).content.forEach((n) => void out.push(n));
  return out;
};

/** Whether a container takes blocks of these types at an index, as a person sees it (not only as the schema does). */
function takes($at: ResolvedPos, index: number, types: readonly NodeType[]): boolean {
  const parent = $at.parent;
  // The first line of an item is the item: nothing goes before it inside the item.
  if (isItem(parent) && index === 0) return false;
  // Columns inside a column would be too narrow to read.
  if (parent.type.name === "column" && types.some((t) => t.name === "columns")) return false;
  return types.every((t) => parent.canReplaceWith(index, index, t));
}

/**
 * What happens to the blocks of `span` when they are put at `at` (any place between blocks), or `null` when that
 * place is inside them or cannot hold them.
 *
 * @example landingAt(doc, { from, to }, doc.content.size) // at the end of the page
 * @since 0.1.0
 */
export function landingAt(doc: ProseNode, span: BlockSpan, at: number): Landing | null {
  if (at > span.from && at < span.to) return null;
  const nodes = childrenOf(doc, span);
  const home = doc.resolve(span.from).parent;
  const ownList = isItem(nodes[0]) && isList(home) ? home : null;
  let pos = at;
  let split = false;
  let $at = doc.resolve(pos);
  if (nodes.length === 0 || $at.parent.inlineContent) return null;
  if (isList($at.parent)) {
    if (ownList && ITEM_OF[$at.parent.type.name] === nodes[0]?.type.name)
      return { pos, split, wrap: null, noop: at === span.from || at === span.to };
    if ($at.index() === 0) pos = $at.before();
    else if ($at.index() === $at.parent.childCount) pos = $at.after();
    else split = true;
    $at = doc.resolve(split ? $at.before() : pos);
  }
  const index = $at.index() + (split ? 1 : 0);
  if (!takes($at, index, ownList ? [ownList.type] : nodes.map((n) => n.type))) return null;
  if (!ownList)
    return { pos, split, wrap: null, noop: !split && (pos === span.from || pos === span.to) };
  return split
    ? { pos, split, wrap: ownList.type.name, noop: false }
    : landingOfItems(doc, span, ownList, $at);
}

/** Items put where no list is: they join a list of their kind right there, or start their own. */
function landingOfItems(
  doc: ProseNode,
  span: BlockSpan,
  own: ProseNode,
  $at: ResolvedPos,
): Landing | null {
  const pos = $at.pos;
  const start = doc.resolve(span.from).before();
  const whole = own.content.size === span.to - span.from;
  if (whole && (pos === start || pos === start + own.nodeSize))
    return { pos, split: false, wrap: own.type.name, noop: true };
  // Beside a list of its own kind an item joins that list: two of them in a row would look like one.
  if ($at.nodeBefore?.type === own.type) return landingAt(doc, span, pos - 1);
  if ($at.nodeAfter?.type === own.type) return landingAt(doc, span, pos + 1);
  return { pos, split: false, wrap: own.type.name, noop: false };
}

/** The same blocks without their identity, for a copy (the engine gives new ids). */
function anonymous(node: ProseNode): ProseNode {
  if (node.isText || node.isInline) return node;
  const kids: ProseNode[] = [];
  node.content.forEach((n) => void kids.push(anonymous(n)));
  const attrs = "id" in node.attrs ? { ...node.attrs, id: null } : node.attrs;
  return node.type.create(attrs, Fragment.from(kids), node.marks);
}

/** Take the column that holds `$at` out of its block. The last but one takes the whole block of columns along. */
function dropColumn(tr: Transaction, $at: ResolvedPos): void {
  const depth = $at.depth;
  const columns = $at.node(depth - 1);
  if (columns.childCount > 2) {
    tr.delete($at.before(), $at.after());
    return;
  }
  const other = $at.index(depth - 1) === 0 ? 1 : 0;
  const start = $at.before(depth - 1);
  const keep = other === 0 ? start + 1 : start + 1 + $at.parent.nodeSize;
  const size = columns.child(other).content.size;
  tr.step(
    new ReplaceAroundStep(
      start,
      start + columns.nodeSize,
      keep + 1,
      keep + 1 + size,
      Slice.empty,
      0,
    ),
  );
}

/**
 * Remove a range of blocks the way a person takes them away: a list or a column that held nothing else goes with them,
 * and the two halves of a list they stood between become one again.
 *
 * @internal
 */
export function takeOut(tr: Transaction, span: BlockSpan): void {
  let { from, to } = span;
  for (;;) {
    const $from = tr.doc.resolve(from);
    const parent = $from.parent;
    const all = from === $from.start() && to === $from.end();
    if (all && isList(parent)) {
      from = $from.before();
      to = from + parent.nodeSize;
      continue;
    }
    if (all && parent.type.name === "column") {
      dropColumn(tr, $from);
      return;
    }
    const empty = tr.doc.type.schema.nodes["paragraph"];
    if (all && empty && !parent.canReplace(0, parent.childCount)) {
      tr.replaceWith(from, to, empty.create()); // a callout, a quote, the page: it stays, with an empty line
      return;
    }
    tr.delete(from, to);
    joinAt(tr, from);
    return;
  }
}

/**
 * Put the caret where blocks were taken away at `pos`: in the line after them, else in the one before. It never picks a
 * picture or a divider, which the next letter would replace, nor goes into a caption (EC-SEL-12); between two of those
 * it stands in the gap, where typing begins a new line.
 *
 * @internal
 */
export function landAt(tr: Transaction, pos: number): void {
  const $at = tr.doc.resolve(Math.min(pos, tr.doc.content.size));
  for (const way of [1, -1] as const) {
    const node = way > 0 ? $at.nodeAfter : $at.nodeBefore;
    const found = node && Selection.findFrom($at, way, true);
    const isNear =
      found &&
      (way > 0 ? found.from < $at.pos + node.nodeSize : found.from > $at.pos - node.nodeSize);
    if (isNear && isLine(found.$from.parent)) {
      tr.setSelection(found);
      return;
    }
  }
  tr.setSelection($at.parent.isTextblock ? Selection.near($at) : new GapCursor($at));
}

/** Where the blocks are after {@link land}: the range they fill now. */
export type Landed = BlockSpan;

/**
 * The range between two mapped edges. A join at an edge pulls it one level in; both ends are brought to one container.
 */
function settled(tr: Transaction, from: number, to: number): Landed {
  let $a = tr.doc.resolve(from);
  let $b = tr.doc.resolve(to);
  while ($a.depth > $b.depth && $a.depth > 0) {
    if (isList($a.parent) && $b.nodeBefore === $a.parent) $b = tr.doc.resolve($b.pos - 1);
    else $a = tr.doc.resolve($a.before());
  }
  while ($b.depth > $a.depth && $b.depth > 0) {
    if (isList($b.parent) && $a.nodeAfter === $b.parent) $a = tr.doc.resolve($a.pos + 1);
    else $b = tr.doc.resolve($b.after());
  }
  // A list at each end that joined the half it touches: they are in two lists now, and only the lists make one run.
  while (!$a.sameParent($b)) {
    $a = tr.doc.resolve($a.before());
    $b = tr.doc.resolve($b.after());
  }
  return { from: $a.pos, to: $b.pos };
}

/**
 * Put the blocks of `span` at a {@link Landing} (`copy`: leave them where they are too). Everything happens in `tr`, so
 * it is one undo step. Returns the range the blocks fill afterward.
 *
 * @example
 * const at = landingAt(state.doc, span, pos);
 * if (at && !at.noop) land(tr, span, at);
 * @since 0.1.0
 */
export function land(tr: Transaction, span: BlockSpan, at: Landing, copy = false): Landed {
  const doc = tr.doc;
  const schema = doc.type.schema;
  let nodes = childrenOf(doc, span);
  if (copy) nodes = nodes.map(anonymous);
  const list = at.wrap ? schema.nodes[at.wrap] : undefined;
  if (list) {
    const home = doc.resolve(span.from).parent;
    const attrs = { ...home.attrs, id: null, ...("start" in home.attrs ? { start: 1 } : {}) };
    nodes = [list.create(attrs, nodes)];
  }
  let slice = new Slice(Fragment.from(nodes), 0, 0);
  if (at.split) {
    const $at = doc.resolve(at.pos);
    const half = $at.parent;
    const rest = restOf(half, $at.index());
    slice = new Slice(
      Fragment.from([half.type.create(half.attrs), ...nodes, half.type.create(rest)]),
      1,
      1,
    );
  }
  const steps = tr.steps.length;
  tr.step(new ReplaceStep(at.pos, at.pos, slice));
  const edge = at.pos + (at.split ? 1 : 0) + (list ? 1 : 0);
  const size = nodes.reduce((n, node) => n + node.nodeSize, 0) - (list ? 2 : 0);
  return finish(tr, span, copy, edge, edge + size, steps);
}

/** After the insertion: take the originals out, close the seams and say where the blocks are. */
function finish(
  tr: Transaction,
  span: BlockSpan,
  copy: boolean,
  from: number,
  to: number,
  steps: number,
): Landed {
  const inserted = tr.steps.length;
  if (!copy) {
    const map = tr.mapping.slice(steps);
    takeOut(tr, { from: map.map(span.from, 1), to: map.map(span.to, -1) });
  }
  const at = (pos: number, assoc: 1 | -1): number => tr.mapping.slice(inserted).map(pos, assoc);
  joinAt(tr, at(to, 1));
  joinAt(tr, at(from, -1));
  return settled(tr, at(from, 1), at(to, -1));
}

/** The side of a block, along the line of text. */
export type Side = "start" | "end";

/** A place beside a block: in a column of its own. */
export interface Beside {
  /** The block they go beside, or the column when `column` is set. */
  readonly pos: number;
  readonly side: Side;
  readonly column: boolean;
  readonly noop: boolean;
}

/** The most columns side by side. */
const MAX_COLUMNS = 5;
/** Lines across the page: they do not go in a column. */
// module-state-ok: immutable schema vocabulary
const ACROSS: ReadonlySet<string> = new Set(["columns", "pageBreak", "divider"]);

/**
 * Whether the blocks of `span` can go beside the block at `pos` (a new pair of columns) or beside the column at `pos`.
 *
 * @example besideAt(doc, span, imagePos, "end")
 * @since 0.1.0
 */
export function besideAt(doc: ProseNode, span: BlockSpan, pos: number, side: Side): Beside | null {
  const target = doc.nodeAt(pos);
  const columns = doc.type.schema.nodes["columns"];
  const nodes = childrenOf(doc, span);
  if (
    !target ||
    !columns ||
    nodes.some((n) => n.type.name === "columns" || n.type.name === "pageBreak")
  )
    return null;
  const $pos = doc.resolve(pos);
  const inside = span.from <= pos && span.to >= pos + target.nodeSize;
  if (target.type.name === "column") {
    const $from = doc.resolve(span.from);
    const own =
      $from.parent.type.name === "column" &&
      $from.node(-1) === $pos.parent &&
      span.from === $from.start() &&
      span.to === $from.end();
    if (!own && $pos.parent.childCount >= MAX_COLUMNS) return null;
    const index = $pos.index() + (side === "end" ? 1 : 0);
    const now = own ? $from.index(-1) : -1;
    return { pos, side, column: true, noop: own && (index === now || index === now + 1) };
  }
  const parent = $pos.parent.type.name;
  if (inside) return { pos, side, column: false, noop: true };
  if (
    span.from >= pos &&
    span.to <= pos + target.nodeSize &&
    isItem(nodes[0]) &&
    target.childCount === nodes.length
  )
    return { pos, side, column: false, noop: true }; // the only item of the list it would stand beside
  if (ACROSS.has(target.type.name) || (parent !== "doc" && parent !== "toggleContent")) return null;
  return $pos.parent.canReplaceWith($pos.index(), $pos.index() + 1, columns)
    ? { pos, side, column: false, noop: false }
    : null;
}

/**
 * Put the blocks of `span` beside a block (see {@link besideAt}), in one undo step.
 *
 * @since 0.1.0
 */
export function landBeside(tr: Transaction, span: BlockSpan, at: Beside, copy = false): Landed {
  const doc = tr.doc;
  const { columns, column } = doc.type.schema.nodes;
  const target = doc.nodeAt(at.pos);
  if (!target || !columns || !column) return span;
  let nodes = childrenOf(doc, span);
  if (copy) nodes = nodes.map(anonymous);
  const home = doc.resolve(span.from).parent;
  if (isItem(nodes[0]) && isList(home))
    nodes = [home.type.create({ ...home.attrs, id: null }, nodes)];
  const made = column.create(null, nodes);
  const steps = tr.steps.length;
  if (at.column) {
    const $pos = doc.resolve(at.pos);
    const all = $pos.parent;
    const $from = doc.resolve(span.from);
    if (
      !copy &&
      $from.depth > 1 &&
      $from.node(-1) === all &&
      $from.parent.content.size === span.to - span.from
    ) {
      // Only the order of the columns changes.
      const kids: ProseNode[] = [];
      all.forEach((n) => void kids.push(n));
      const was = $from.index(-1);
      const mover = kids[was];
      let to = $pos.index() + (at.side === "end" ? 1 : 0);
      if (!mover) return span;
      kids.splice(was, 1);
      if (to > was) to -= 1;
      kids.splice(to, 0, mover);
      tr.replaceWith($pos.start(), $pos.end(), kids);
      const from = $pos.start() + kids.slice(0, to).reduce((n, k) => n + k.nodeSize, 0) + 1;
      return { from, to: from + mover.content.size };
    }
    const pos = at.pos + (at.side === "end" ? target.nodeSize : 0);
    tr.step(new ReplaceStep(pos, pos, new Slice(Fragment.from(made), 0, 0)));
    return finish(tr, span, copy, pos + 1, pos + 1 + made.content.size, steps);
  }
  const end = at.pos + target.nodeSize;
  const first = at.side === "end";
  const shell = columns.create(null, first ? [column.create(), made] : [made, column.create()]);
  tr.step(
    new ReplaceAroundStep(
      at.pos,
      end,
      at.pos,
      end,
      new Slice(Fragment.from(shell), 0, 0),
      first ? 2 : 2 + made.nodeSize,
    ),
  );
  const from = first ? at.pos + 2 + target.nodeSize + 2 : at.pos + 2;
  return finish(tr, span, copy, from, from + made.content.size, steps);
}

/**
 * The next place up (`-1`) or down (`1`) for the blocks of `span`: past the next block, one item at a time through a
 * list, and out of the container at its end. `null` at the end of the page (and at the edge of a table cell).
 *
 * @since 0.1.0
 */
export function nextLanding(doc: ProseNode, span: BlockSpan, dir: -1 | 1): Landing | null {
  const items = isItem(doc.resolve(span.from).nodeAfter);
  let pos = dir === 1 ? span.to : span.from;
  for (;;) {
    const $pos = doc.resolve(pos);
    const next = dir === 1 ? $pos.nodeAfter : $pos.nodeBefore;
    if (next) {
      const step =
        isList(next) && !(items && isList($pos.parent))
          ? dir === 1
            ? next.firstChild
            : next.lastChild
          : null;
      pos += dir * (step ? step.nodeSize + 1 : next.nodeSize);
    } else {
      if ($pos.depth === 0 || isCell($pos.parent)) return null;
      pos += dir;
    }
    const at = landingAt(doc, span, pos);
    if (at && !at.noop) return at;
  }
}
