import {
  Fragment,
  type Mapping,
  type ProseNode,
  type ResolvedPos,
  type Transaction,
} from "../kernel/index.ts";
import { firstId } from "./fillers.ts";
import { idOf, type Range } from "./ranges.ts";

const roleOf = (node: ProseNode): string | null => {
  const role: unknown = node.type.spec["tableRole"];
  return role === "header_cell" ? "cell" : typeof role === "string" ? role : null;
};

/** A picture has a line for its caption, and is something without it. */
export const isWhole = (node: ProseNode): boolean =>
  node.isBlock && (node.isLeaf || (node.isTextblock && node.type.spec.draggable === true));

/** First position of every block id in `doc`, skipping ranges where `skip` holds. */
export function positionsOf(
  doc: ProseNode,
  skip: (pos: number) => boolean,
): ReadonlyMap<string, number> {
  const out = new Map<string, number>();
  doc.descendants((node, pos) => {
    if (skip(pos)) return false;
    const id = idOf(node);
    if (id !== null && !out.has(id)) out.set(id, pos);
    return !node.isTextblock;
  });
  return out;
}

/** The block around these words that went, or the one around it that went with it. */
export function highestGone(
  $at: ResolvedPos,
  lost: readonly Range[],
  isGone: (from: number, to: number) => boolean,
  places: ReadonlyMap<string, number>,
): { readonly pos: number; readonly node: ProseNode } | null {
  let top: { pos: number; node: ProseNode } | null = null;
  const own = $at.parent.isTextblock ? null : $at.nodeAfter;
  if (own && lost[0]) top = { pos: lost[0].from, node: own };
  for (let depth = $at.depth; depth > 0; depth--) {
    const node = $at.node(depth);
    if (!isGone($at.before(depth), $at.after(depth)) || places.has(idOf(node) ?? "")) break;
    top = { pos: $at.before(depth), node };
  }
  return top;
}

/** A cell alone makes a hole in every other row: the cells that went with it come back too, empty. */
export function withTheirColumn(
  before: ProseNode,
  whole: ReadonlyMap<number, ProseNode>,
  isGone: (from: number, to: number) => boolean,
): ReadonlyMap<number, ProseNode> {
  const out = new Map(whole);
  for (const [pos, node] of whole) {
    if (roleOf(node) !== "cell") continue;
    const $cell = before.resolve(pos);
    const start = $cell.start(-1);
    $cell.node(-1).forEach((row, offset) => {
      const from = start + offset;
      if (isGone(from, from + row.nodeSize)) return;
      row.forEach((cell, at) => {
        const cellAt = from + 1 + at;
        if (isGone(cellAt, cellAt + cell.nodeSize)) out.set(cellAt, cell);
      });
    });
  }
  return out;
}

/** The block with nothing in it but what others wrote. A table keeps its cells, whatever is in them. */
export function prune(
  node: ProseNode,
  pos: number,
  lost: readonly Range[],
  places: ReadonlyMap<string, number>,
): ProseNode | null {
  const end = pos + node.nodeSize;
  if (lost.some((range) => range.from <= pos && range.to >= end)) return node;
  if (node.isTextblock) {
    const parts = lost
      .filter((range) => range.from > pos && range.to < end)
      .map((range) => node.content.cut(range.from - pos - 1, range.to - pos - 1));
    return node.copy(parts.reduce((all, part) => all.append(part), Fragment.empty));
  }
  if (node.isLeaf) return node;
  const all: ProseNode[] = [];
  const theirs: ProseNode[] = [];
  node.forEach((child, offset) => {
    const at = pos + 1 + offset;
    if (places.has(idOf(child) ?? "")) return; // it is somewhere else on the page
    const left = prune(child, at, lost, places);
    if (!left) return;
    all.push(left);
    if (lost.some((range) => range.from >= at && range.to <= at + child.nodeSize))
      theirs.push(left);
  });
  const only = Fragment.fromArray(theirs);
  if (roleOf(node) === null && theirs.length > 0 && node.type.validContent(only))
    return node.copy(only);
  const rest = Fragment.fromArray(all);
  return node.type.validContent(rest)
    ? node.copy(rest)
    : node.type.createAndFill(node.attrs, rest, node.marks);
}

/** Where a block that went has its place in the page after the undo. */
export function placeFor(
  { after: page, mapping }: { readonly after: ProseNode; readonly mapping: Mapping },
  $was: ResolvedPos,
  node: ProseNode,
  places: ReadonlyMap<string, number>,
): number {
  const holder = idOf($was.parent);
  const moved = mapping.mapResult($was.depth > 0 ? $was.before() : 0, -1);
  const stands = $was.depth === 0 || (holder === null ? !moved.deletedAfter : false);
  const here = holder === null ? undefined : places.get(holder);
  if (stands || (here !== undefined && here === moved.pos)) return mapping.map($was.pos, -1);
  // What held it was written anew: beside the neighbor it had.
  const beside = (sibling: ProseNode, after: boolean): number | null => {
    const at = places.get(firstId(sibling) ?? "");
    if (at === undefined) return null;
    const $at = page.resolve(at + 1);
    for (let depth = $at.depth; depth > 0; depth--)
      if (
        $at.node(depth).type === sibling.type ||
        roleOf($at.node(depth)) === (roleOf(sibling) ?? "")
      )
        return after ? $at.after(depth) : $at.before(depth);
    return null;
  };
  const index = $was.index();
  for (let i = index - 1; i >= 0; i--) {
    const at = beside($was.parent.child(i), true);
    if (at !== null) return at;
  }
  for (let i = index + 1; i < $was.parent.childCount; i++) {
    const at = beside($was.parent.child(i), false);
    if (at !== null) return at;
  }
  const inside = here === undefined ? null : page.nodeAt(here);
  return inside && here !== undefined && inside.type.contentMatch.matchType(node.type)
    ? here + 1
    : mapping.map($was.pos, -1);
}

/** Insert `content` at or near `at`, choosing the nearest valid container position. */
export function insertOne(tr: Transaction, at: number, content: Fragment | ProseNode): void {
  const $at = tr.doc.resolve(Math.min(at, tr.doc.content.size));
  if (content instanceof Fragment) {
    const line = $at.parent.isTextblock && $at.parent.type.validContent(content);
    if (line) tr.insert($at.pos, content);
    else {
      const type = $at.parent.isTextblock
        ? null
        : $at.parent.contentMatchAt($at.index()).defaultType;
      if (type?.isTextblock) tr.insert($at.pos, type.create(null, content));
    }
    return;
  }
  // The nearest place at or behind it that takes such a block.
  for (let $pos = $at; ; $pos = tr.doc.resolve($pos.after())) {
    const index = $pos.index();
    if (!$pos.parent.isTextblock && $pos.parent.canReplaceWith(index, index, content.type)) {
      tr.insert($pos.pos, content);
      return;
    }
    if ($pos.depth === 0) break;
  }
  // An item without its list: its lines.
  const inner: ProseNode[] = [];
  content.forEach((child) => void inner.push(child));
  for (const child of inner.reverse()) insertOne(tr, at, child);
}

/**
 * I moved a block and somebody else moved it again: the undo of mine writes it at the old place, and it is there twice.
 * Theirs stays. Or somebody took it away, or joined it with another line: then it has no old place to go back to.
 */
export function doublesIn(
  after: ProseNode,
  added: readonly Range[],
  /** Blocks that were not there before the undo, and that it did not take away either. */
  isStale: (id: string, node: ProseNode, pos: number) => boolean,
): readonly Range[] {
  const isNew = (from: number, to: number): boolean =>
    added.some((r) => r.from <= from && r.to >= to);
  const written = new Map<string, Range>();
  for (const { from, to } of added)
    after.nodesBetween(from, Math.min(to, after.content.size), (node, pos) => {
      const id = idOf(node);
      const end = pos + node.nodeSize;
      if (id !== null && isNew(pos, end)) written.set(id, { from: pos, to: end });
      return !node.isTextblock;
    });
  if (written.size === 0) return [];
  const out: Range[] = [];
  const drop = (copy: Range, isLine: boolean): void => {
    let $copy = after.resolve(copy.from);
    let range = copy;
    // What held nothing else goes with it.
    while (
      $copy.parent.childCount === 1 &&
      $copy.depth > 0 &&
      isNew($copy.before(), $copy.after())
    ) {
      range = { from: $copy.before(), to: $copy.after() };
      $copy = after.resolve(range.from);
    }
    const index = $copy.index();
    if ($copy.parent.canReplace(index, index + 1)) out.push(range);
    // The item it is in needs a line: an empty one.
    else if (isLine && copy.to - copy.from > 2) out.push({ from: copy.from + 1, to: copy.to - 1 });
  };
  after.descendants((node, pos) => {
    const copy = written.get(idOf(node) ?? "");
    if (copy && !isNew(pos, pos + node.nodeSize)) drop(copy, node.isTextblock);
    return !node.isTextblock;
  });
  for (const [id, copy] of written) {
    const node = after.nodeAt(copy.from);
    if (node && isStale(id, node, copy.from)) drop(copy, node.isTextblock);
  }
  // (The list and its only item are the same place twice.)
  return out.filter(
    (a, i) =>
      !out.some((b, j) => {
        const same = b.from === a.from && b.to === a.to;
        return same ? j < i : b.from <= a.from && b.to >= a.to;
      }),
  );
}
