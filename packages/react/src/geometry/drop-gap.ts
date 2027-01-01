import type { SatrainEditor } from "@satrain/core";
import type { BlockSpan } from "@satrain/core/engine";
import { rectOf } from "./rect.ts";

/** The engine view (structurally typed through the editor). */
export type View = SatrainEditor["tiptap"]["view"];
/** A document. */
export type Doc = View["state"]["doc"];
/** A box in viewport coordinates. */
export type Box = ReturnType<typeof rectOf>;

/** The gap under a pointer. */
export interface Hit {
  /** A place in the gap. */
  readonly pos: number;
  /** The blocks and containers around the pointer, innermost first. */
  readonly path: readonly { readonly pos: number }[];
  /** The closed toggle the pointer is on. */
  readonly closed?: number;
}

/** A place in a gap; `toggle`: at the end of the hidden content of the closed toggle there. */
export interface Place {
  readonly pos: number;
  readonly toggle?: number;
}

/** Whether a node is one of the three lists. */
export const isList = (node: Doc): boolean => /^(bullet|ordered|task)List$/.test(node.type.name);
const isItem = (node: Doc): boolean => /^(list|task)Item$/.test(node.type.name);
const isCell = (node: Doc): boolean => /^table(Cell|Header)$/.test(node.type.name);
/** Drawn as a box: a place inside it is meant only while the pointer is inside. */
const isBox = (node: Doc): boolean => /^(callout|blockquote|toggle|columns)$/.test(node.type.name);

const elementAt = (view: View, pos: number): Element | null => {
  const el = view.nodeDOM(pos);
  return el instanceof Element ? el : null;
};
const isClosed = (view: View, pos: number, node: Doc): boolean =>
  node.type.name === "toggle" && !elementAt(view, pos)?.hasAttribute("data-open");

/** Whether blocks can be put between the children of a node (a closed toggle shows none). */
const isOpen = (view: View, pos: number, node: Doc): boolean =>
  isList(node) ||
  isItem(node) ||
  /^(callout|blockquote|toggleContent)$/.test(node.type.name) ||
  (node.type.name === "toggle" && !isClosed(view, pos, node));

/** Columns drawn under each other (a narrow page) are read from top to bottom. */
const stacked = (view: View, pos: number): boolean => {
  const el = elementAt(view, pos);
  const [first, second] = el?.children ?? [];
  return first && second ? rectOf(second).top >= rectOf(first).bottom : false;
};

/** The first child whose bottom is below `y`, by halving (a page can have thousands). */
function childAt(
  view: View,
  parent: Doc,
  start: number,
  y: number,
): { index: number; pos: number } {
  const offsets: number[] = [];
  parent.forEach((_n, offset) => void offsets.push(start + offset));
  let lo = 0;
  let hi = offsets.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const el = elementAt(view, offsets[mid] ?? start);
    if (el && rectOf(el).bottom > y) hi = mid;
    else lo = mid + 1;
  }
  return { index: lo, pos: offsets[lo] ?? start + parent.content.size };
}

/** The column at a pointer: the last one that starts before it. */
function columnAt(view: View, columns: Doc, start: number, x: number, rtl: boolean): number {
  let found = start;
  columns.forEach((_n, offset, i) => {
    const el = elementAt(view, start + offset);
    if (!el || i === 0) return;
    const r = rectOf(el);
    if (rtl ? x <= r.right : x >= r.left) found = start + offset;
  });
  return found;
}

/** The cell at a pointer, unless the pointer is on the outer half of the first or last row (above or below the table). */
function cellAt(view: View, table: Doc, pos: number, x: number, y: number): number | null {
  let hit: number | null = null;
  table.forEach((row, rowAt, i) => {
    const tr = elementAt(view, pos + 1 + rowAt);
    if (!tr) return;
    const r = rectOf(tr);
    const half = (r.bottom - r.top) / 2;
    const top = i === 0 ? r.top + half : r.top;
    const bottom = i === table.childCount - 1 ? r.bottom - half : r.bottom;
    if (y < top || y >= bottom) return;
    row.forEach((_c, cellAtRow) => {
      const cell = pos + 2 + rowAt + cellAtRow;
      const el = elementAt(view, cell);
      if (!el) return;
      const c = rectOf(el);
      if (x >= c.left && x < c.right) hit = cell;
    });
  });
  return hit;
}

/** Whether every dragged block may be in a cell. */
function fitsCell(view: View, dragged: BlockSpan): boolean {
  const cell = view.state.schema.nodes["tableCell"];
  if (!cell) return false;
  let ok = true;
  view.state.doc.slice(dragged.from, dragged.to).content.forEach((n) => {
    if (isItem(n as Doc) || !cell.contentMatch.matchType(n.type)) ok = false;
  });
  return ok;
}

/** The gap nearest to a pointer by height, found from the boxes on screen, so there is no place without one. */
export function gapAt(
  view: View,
  x: number,
  y: number,
  rtl: boolean,
  dragged: BlockSpan,
): Hit | null {
  const path: { pos: number }[] = [];
  const done = (pos: number, closed?: number): Hit => ({
    pos,
    path: path.toReversed?.() ?? [...path].reverse(),
    ...(closed === undefined ? {} : { closed }),
  });
  let parent: Doc = view.state.doc;
  let start = 0;
  for (;;) {
    const { index, pos } = childAt(view, parent, start, y);
    const node = index < parent.childCount ? parent.child(index) : null;
    const el = node ? elementAt(view, pos) : null;
    if (!node || !el) return done(pos);
    const r = rectOf(el);
    if (y < r.top) return done(pos);
    path.push({ pos });
    const after = y >= (r.top + r.bottom) / 2 ? pos + node.nodeSize : pos;
    // Over itself: nothing in it is a place for it.
    if (pos >= dragged.from && pos < dragged.to) return done(after);
    if (node.type.name === "columns") {
      const column = stacked(view, pos)
        ? childAt(view, node, pos + 1, y).pos
        : columnAt(view, node, pos + 1, x, rtl);
      const inner = view.state.doc.nodeAt(column);
      if (!inner) return done(pos + node.nodeSize);
      path.push({ pos: column });
      parent = inner;
      start = column + 1;
      continue;
    }
    if (node.type.name === "table" && fitsCell(view, dragged)) {
      const cell = cellAt(view, node, pos, x, y);
      const inner = cell === null ? null : view.state.doc.nodeAt(cell);
      if (cell !== null && inner) {
        parent = inner;
        start = cell + 1;
        continue;
      }
    }
    if (isOpen(view, pos, node)) {
      parent = node;
      start = pos + 1;
      continue;
    }
    return done(after, isClosed(view, pos, node) ? pos : undefined);
  }
}

/** Every place between the same two lines, going up from `pos` (`-1`) or down (`1`). */
function walk(view: View, pos: number, dir: -1 | 1): Place[] {
  const { doc } = view.state;
  const out: Place[] = [];
  let p = pos;
  for (;;) {
    const $p = doc.resolve(p);
    const next = (dir === 1 ? $p.nodeAfter : $p.nodeBefore) as Doc | null;
    if (next) {
      const at = dir === 1 ? p : p - next.nodeSize;
      if (dir === -1 && isClosed(view, at, next)) {
        // The hidden content of a closed toggle: its own last place.
        out.push({ pos: p - 2, toggle: at });
        return out;
      }
      if (!isOpen(view, at, next)) return out;
      p += dir;
    } else {
      const parent = $p.parent as Doc;
      if ($p.depth === 0 || isCell(parent)) return out;
      p =
        parent.type.name === "column"
          ? dir === 1
            ? $p.after($p.depth - 1)
            : $p.before($p.depth - 1)
          : p + dir;
    }
    out.push({ pos: p });
  }
}

/**
 * The places a gap stands for: between two lines of a page there is one gap to the eye, and one place in every
 * container that ends or starts there. The dragged blocks count as gone, so the gaps above and below them are one.
 */
export function placesOf(view: View, hit: Hit, dragged: BlockSpan): Place[] {
  const { doc } = view.state;
  const around = (pos: number): Place[] => [...walk(view, pos, -1), { pos }, ...walk(view, pos, 1)];
  const places = new Map<number, Place>();
  const add = (list: readonly Place[]): void => {
    for (const p of list) if (!places.has(p.pos)) places.set(p.pos, p);
  };
  add(around(hit.pos));
  if (places.has(dragged.from)) add(around(dragged.to));
  if (places.has(dragged.to)) add(around(dragged.from));
  const $hit = doc.resolve(hit.pos);
  const boxes = new Set<number>();
  for (let d = $hit.depth; d > 0; d--) if (isBox($hit.node(d) as Doc)) boxes.add($hit.before(d));
  return [...places.values()].filter((place) => {
    const $p = doc.resolve(place.pos);
    // The first line of a quote or a callout is the block itself: above it is above the block.
    if (
      $p.index() === 0 &&
      /^(callout|blockquote)$/.test($p.parent.type.name) &&
      $p.nodeAfter?.isTextblock
    )
      return false;
    for (let d = $p.depth; d > 0; d--)
      if (isBox($p.node(d) as Doc) && !boxes.has($p.before(d)) && place.toggle !== $p.before(d))
        return false;
    return true;
  });
}
