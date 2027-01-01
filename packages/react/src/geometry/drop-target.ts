import type { SatrainEditor } from "@satrain/core";
import {
  type Beside,
  type BlockSpan,
  besideAt,
  type Landing,
  landingAt,
} from "@satrain/core/engine";
import { type Box, type Doc, gapAt, type Hit, isList, placesOf, type View } from "./drop-gap.ts";
import { rectOf } from "./rect.ts";

/** The line that shows where the blocks go: along the text (`y`) or, beside a block, up and down (`x`). */
export interface DropLine {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** Where a drag would land. */
export interface DropTarget {
  readonly at: Landing | Beside;
  readonly line: DropLine;
  /** The block the line is next to: when the page changes under the drag, the aim follows it. */
  readonly targetId: string | null;
  /** The closed toggle under the pointer: held there, it opens. */
  readonly toggle?: string;
  /** The closed toggle the blocks go into: it opens with the drop, or they would be gone from sight. */
  readonly into?: string;
}

/** The blocks being dragged: contiguous siblings, as a document range. */
export interface Dragged extends BlockSpan {
  readonly ids: readonly string[];
}

/** What a drag remembers between two frames (see {@link depthOf}). */
export interface DropMemo {
  gap: number;
  x: number;
  since: number;
}

// module-state-ok: immutable geometry constants (docs/internals/behaviors.md §7.3)
/** How far outside a level's edge the pointer may be and still mean it. */
const SLACK = 16;
/** One level deeper or shallower for each step sideways. */
const STEP = 28;
/** A pointer that has just arrived in a gap is still on its way: how it got there says nothing about depth. */
const ARRIVAL_MS = 120;
/** The edge of a block that means "beside it". */
const BESIDE = 40;
/** Left of the handle: clear of a drag straight up or down along the margin. */
const BESIDE_START = 72;
/** Columns on a narrower page would be too narrow to read. */
const COLUMNS_FROM = 480;

interface Level {
  readonly at: Landing;
  readonly line: DropLine;
  /** A level that nothing has yet: inside the item above, inside a closed toggle. It has to be asked for. */
  readonly deeper: boolean;
  readonly targetId: string | null;
  readonly depth: number;
  readonly into?: string;
}

const idOf = (node: { attrs: Record<string, unknown> } | null | undefined): string | null => {
  const id = node?.attrs["id"];
  return typeof id === "string" ? id : null;
};

/** The inner box of a container: where a block in it starts and ends. */
function contentBox(el: Element): { left: number; right: number } {
  const r = rectOf(el);
  const cs = el.ownerDocument.defaultView?.getComputedStyle(el);
  const px = (v: string | undefined): number => Number.parseFloat(v ?? "") || 0;
  return {
    left: r.left + px(cs?.borderLeftWidth) + px(cs?.paddingLeft),
    right: r.right - px(cs?.borderRightWidth) - px(cs?.paddingRight),
  };
}

/** The line of a landing: between the two blocks it separates, as wide as the container it is in. */
function lineAt(view: View, at: Landing): { line: DropLine; targetId: string | null } | null {
  const $at = view.state.doc.resolve(at.pos);
  const prev = $at.nodeBefore;
  const next = $at.nodeAfter;
  const box = (pos: number): { el: Element; r: Box } | null => {
    const el = view.nodeDOM(pos);
    return el instanceof Element ? { el, r: rectOf(el) } : null;
  };
  const a = prev ? box(at.pos - prev.nodeSize) : null;
  const b = next ? box(at.pos) : null;
  // Around a cut list the blocks go where the list is, not where its items are.
  const list = at.split || at.wrap ? $at.parent : null;
  const parent = (a ?? b)?.el.parentElement;
  let sides: { left: number; right: number } | null = null;
  if (list && at.split) {
    const el = view.nodeDOM($at.before());
    sides = el?.parentElement ? contentBox(el.parentElement) : null;
  } else if (isList($at.parent)) sides = (a ?? b)?.r ?? null;
  else if (parent) sides = contentBox(parent);
  else {
    const el = view.domAtPos(at.pos).node;
    sides = el instanceof Element ? contentBox(el) : null;
  }
  if (!sides) return null;
  let y: number;
  if (a && b) y = (a.r.bottom + b.r.top) / 2;
  else if (a) y = a.r.bottom + 2;
  else if (b) y = b.r.top - 2;
  else {
    const el = view.domAtPos(at.pos).node;
    if (!(el instanceof Element)) return null;
    // An empty body has no line of its own: under the title above it.
    const r = rectOf(el);
    const above = el.closest(".satrain-toggle")?.querySelector(".satrain-toggle__summary");
    y = r.bottom > r.top ? (r.top + r.bottom) / 2 : above ? rectOf(above).bottom + 2 : r.top;
  }
  return {
    line: { left: sides.left, right: sides.right, top: y, bottom: y },
    targetId: idOf(prev) ?? idOf(next),
  };
}

/** Every level the blocks can go to in a gap, from the outermost to the innermost. */
function levelsOf(view: View, dragged: Dragged, hit: Hit): Level[] {
  const { doc } = view.state;
  const seen = new Set<string>();
  const out: Level[] = [];
  for (const place of placesOf(view, hit, dragged)) {
    const at = landingAt(doc, dragged, place.pos);
    if (!at) continue;
    const key = `${at.pos}:${at.split}:${at.wrap ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const $at = doc.resolve(at.pos);
    const inItem = /Item$/.test($at.parent.type.name) && !at.split;
    const first = inItem && $at.index() === 1 && !$at.nodeAfter;
    const drawn = place.toggle !== undefined ? toggleLine(view, place.toggle) : lineAt(view, at);
    if (!drawn) continue;
    const into = place.toggle === undefined ? null : idOf(doc.nodeAt(place.toggle));
    out.push({
      at,
      line: drawn.line,
      targetId: into ?? drawn.targetId,
      ...(into ? { into } : {}),
      // Under a list the item has already, one of another kind stands at a level that is there.
      deeper:
        place.toggle !== undefined ||
        (inItem && (first || (at.wrap !== null && !($at.nodeBefore && isList($at.nodeBefore))))),
      depth: $at.depth - (at.split ? 1 : 0),
    });
  }
  // The end of one list and the start of the next are equally deep: the pointer is on one of them, and that one is meant.
  const near = (l: Level): number => Math.abs(l.at.pos - hit.pos);
  return out
    .filter(
      (l) => !out.some((o) => o.depth === l.depth && o.deeper === l.deeper && near(o) < near(l)),
    )
    .sort((x, y) => x.depth - y.depth);
}

/** The line of "into this closed toggle": under its title, from where its content starts. */
function toggleLine(view: View, pos: number): { line: DropLine; targetId: null } | null {
  const el = view.nodeDOM(pos);
  const summary = el instanceof Element ? el.querySelector(".satrain-toggle__summary") : null;
  if (!summary) return null;
  const r = rectOf(summary);
  return {
    line: { left: r.left, right: r.right, top: r.bottom + 2, bottom: r.bottom + 2 },
    targetId: null,
  };
}

/** The depth of the place next to the line the pointer is on: before the first line of an item is before the item. */
function reachOf(doc: Doc, pos: number): number {
  let $at = doc.resolve(pos);
  while ($at.index() === 0 && /Item$|^(callout|blockquote)$/.test($at.parent.type.name))
    $at = doc.resolve($at.before());
  return $at.depth;
}

/**
 * The level a pointer means. On arrival it is the one of the line it is on (above it or below it), further out when the
 * pointer is before that line's start. From then on every step sideways goes one level in or out, so nesting is asked
 * for by a push, and a hand that drops quickly anywhere on a line gets the plain "between these two".
 */
function depthOf(
  levels: readonly Level[],
  x: number,
  reach: number,
  rtl: boolean,
  memo: DropMemo | undefined,
): number {
  const levelAt = (at: number): number => {
    let found = 0;
    levels.forEach((l, i) => {
      const past = rtl ? at <= l.line.right + SLACK : at >= l.line.left - SLACK;
      if (!l.deeper && l.depth <= reach && past) found = i;
    });
    return found;
  };
  if (!memo) return levelAt(x);
  const now = performance.now();
  const gap = levels[0]?.at.pos ?? -1;
  if (memo.gap !== gap) {
    memo.gap = gap;
    memo.since = now;
  }
  if (now - memo.since < ARRIVAL_MS) memo.x = x;
  const push = Math.trunc(((x - memo.x) * (rtl ? -1 : 1)) / STEP);
  return Math.min(levels.length - 1, Math.max(0, levelAt(memo.x) + push));
}

/** The room between a column and the one beside it. */
function gutterOf(column: Element): number {
  const row = column.parentElement;
  const gap = row && column.ownerDocument.defaultView?.getComputedStyle(row).columnGap;
  return Number.parseFloat(gap ?? "") || 24;
}

/** The gap beside a block or between two columns, when the pointer is at its edge. */
function besideOf(
  view: View,
  dragged: Dragged,
  hit: Hit,
  x: number,
  y: number,
  rtl: boolean,
): DropTarget | null {
  const doc: Doc = view.state.doc;
  const page = rectOf(view.dom);
  if (page.right - page.left < COLUMNS_FROM || !view.state.schema.nodes["columns"]) return null;
  for (const block of hit.path) {
    const $at = doc.resolve(block.pos);
    const parent = $at.parent.type.name;
    if (parent !== "doc" && parent !== "toggleContent" && parent !== "columns") continue;
    const el = view.nodeDOM(block.pos);
    if (!(el instanceof Element)) continue;
    const r = rectOf(el);
    if (y < r.top || y > r.bottom) continue;
    const column = parent === "columns";
    const edge = Math.min(column ? BESIDE / 2 : BESIDE, (r.right - r.left) * 0.15);
    const start = rtl ? x > r.right + BESIDE_START : x < r.left - BESIDE_START;
    const end = rtl ? x < r.left + edge : x > r.right - edge;
    if (!end && !(start && (!column || $at.index() === 0))) continue;
    const side = end ? "end" : "start";
    const at = besideAt(doc, dragged, block.pos, side);
    if (!at || at.noop) continue;
    const gap = column ? gutterOf(el) / 2 : 8;
    const lineX = (side === "end") !== rtl ? r.right + gap : r.left - gap;
    return {
      at,
      line: { left: lineX, right: lineX, top: r.top, bottom: r.bottom },
      targetId: idOf(doc.nodeAt(block.pos)),
    };
  }
  return null;
}

/** Whether the point is over a different editor (two editors on one page keep their own blocks). */
function overOtherEditor(view: View, x: number, y: number): boolean {
  const hit = view.root.elementFromPoint(x, y)?.closest(".satrain-editor, .ProseMirror");
  // What is around this editor, or in it (an editor in a block), is not another one, and neither are its menus and grips.
  return hit != null && !hit.contains(view.dom) && !view.dom.contains(hit);
}

/** Above or below the nearest block around the pointer that can have the dragged ones beside it. */
function nearest(view: View, dragged: Dragged, hit: Hit, y: number): DropTarget | null {
  for (const block of hit.path) {
    const node = view.state.doc.nodeAt(block.pos);
    const el = view.nodeDOM(block.pos);
    if (!node || !(el instanceof Element)) continue;
    const r = rectOf(el);
    const pos = y < (r.top + r.bottom) / 2 ? block.pos : block.pos + node.nodeSize;
    const at = landingAt(view.state.doc, dragged, pos);
    const drawn = at ? lineAt(view, at) : null;
    if (at && drawn) return { at, ...drawn };
  }
  return null;
}

/**
 * What a drop at this point would do. There is always an answer while the pointer
 * is over the page's own editor: the gap nearest by height, at the level the pointer asks for sideways, or beside a
 * block at its edge. Logical: in right to left the start is the right edge.
 */
export function findDropTarget(
  editor: SatrainEditor,
  x: number,
  y: number,
  dragged: Dragged,
  rtl: boolean,
  memo?: DropMemo,
): DropTarget | null {
  const view = editor.tiptap.view;
  if (overOtherEditor(view, x, y)) return null; // blocks never travel into another editor (EC-DND-08)
  const hit = gapAt(view, x, y, rtl, dragged);
  if (!hit) return null;
  const beside = besideOf(view, dragged, hit, x, y, rtl);
  if (beside) return beside;
  const levels = levelsOf(view, dragged, hit);
  const level = levels[depthOf(levels, x, reachOf(view.state.doc, hit.pos), rtl, memo)];
  const toggle = hit.closed !== undefined ? idOf(view.state.doc.nodeAt(hit.closed)) : null;
  const found: DropTarget | null = level
    ? {
        at: level.at,
        line: level.line,
        targetId: level.targetId,
        ...(level.into ? { into: level.into } : {}),
      }
    : nearest(view, dragged, hit, y);
  if (!found) return null;
  // The aim is remembered by the block under the pointer; where there is none, by one the line touches.
  const under = hit.path[0] ? idOf(view.state.doc.nodeAt(hit.path[0].pos)) : null;
  return { ...found, targetId: under ?? found.targetId, ...(toggle ? { toggle } : {}) };
}
