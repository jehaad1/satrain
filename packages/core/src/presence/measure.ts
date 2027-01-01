// Where other people are on the screen. The boxes are read in one go per frame, right before the layer is written, and
// turned into pixels of the layer: no floating surface is placed here, so this does not go through `PositionService`.
import { type EditorView, type ProseNode, Selection } from "../kernel/index.ts";

/** A box on the screen (viewport pixels, or pixels of the layer). */
export interface Area {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The text there runs from right to left. */
  readonly rtl: boolean;
  /** A whole thing (a picture, a line), drawn as a frame. */
  readonly whole?: boolean;
  /** A cell of a table: tinted, with nothing between it and the next one. */
  readonly cell?: boolean;
}

interface Edges {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

/** The layer as the origin of everything in it: a host may have scaled the page. */
export interface Origin {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly width: number;
}

/** Where the layer is, and how much larger than written it is drawn. */
export function originOf(layer: HTMLElement): Origin {
  const box = layer.getBoundingClientRect(); // geometry-ok: see above
  const width = layer.offsetWidth; // geometry-ok: see above
  return { x: box.x, y: box.y, scale: width > 0 ? box.width / width : 1, width };
}

/** Are blocks still gliding to their places? A spinner turns for ever and moves nothing. */
export const isMoving = (el: Element): boolean =>
  (el.getAnimations?.({ subtree: true }) ?? []).some(
    ({ playState, effect }) =>
      playState === "running" && effect?.getComputedTiming().endTime !== Number.POSITIVE_INFINITY,
  );

/** The size of a name, in pixels of the layer. */
export const sizeOf = (el: HTMLElement): { readonly width: number; readonly height: number } => ({
  width: el.offsetWidth, // geometry-ok: see above
  height: el.offsetHeight, // geometry-ok: see above
});

/** Is the pointer on this caret? A few pixels of help: a line is thin. */
export function isAt(el: Element, x: number, y: number): boolean {
  const box = el.getBoundingClientRect(); // geometry-ok: see above
  return Math.abs(x - box.x) < 6 && y > box.y - 4 && y < box.bottom + 2;
}

const scrolls = (value: string): boolean => /auto|scroll|hidden|clip/.test(value);

/** What the boxes around `el` let through of it: a cell scrolled out of its table must not draw a caret beside it. */
export function clipOf(el: Element, until: Element | null = null): Edges {
  let [top, bottom, left, right] = [
    Number.NEGATIVE_INFINITY,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.POSITIVE_INFINITY,
  ];
  const window = el.ownerDocument.defaultView;
  for (let at: Element | null = el; at && at !== until && window; at = at.parentElement) {
    const { overflowX, overflowY } = window.getComputedStyle(at);
    if (!scrolls(overflowX) && !scrolls(overflowY)) continue;
    const box = at.getBoundingClientRect(); // geometry-ok: see above
    if (scrolls(overflowX)) {
      left = Math.max(left, box.left);
      right = Math.min(right, box.right);
    }
    if (scrolls(overflowY)) {
      top = Math.max(top, box.top);
      bottom = Math.min(bottom, box.bottom);
    }
  }
  return { top: Math.max(top, 0), bottom, left, right };
}

/** The element a position is drawn in. */
function elementAt(view: EditorView, pos: number): Element | null {
  const { node, offset } = view.domAtPos(pos);
  const inner = node.childNodes[offset] ?? node;
  return inner instanceof Element ? inner : inner.parentElement;
}

const isRtl = (el: Element): boolean => {
  const style = el.ownerDocument.defaultView?.getComputedStyle(el);
  if (!style?.unicodeBidi.includes("plaintext")) return style?.direction === "rtl";
  return FIRST_STRONG.exec(el.textContent ?? "")?.[1] !== undefined;
};
/** A line that takes its direction from its first letter: is that one written from right to left? */
const FIRST_STRONG =
  /^[^\p{L}]*(?:([\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}])|\p{L})/u;

/** The caret of a person at `pos`; `null` where nothing can be drawn (a closed toggle, scrolled out of its box). */
export function caretArea(view: EditorView, at: number, side: -1 | 1 = 1): Area | null {
  try {
    let pos = at;
    let $pos = view.state.doc.resolve(pos);
    if (!$pos.parent.inlineContent) {
      // Between blocks there is no line to stand in: the nearest one says who it is.
      $pos = Selection.near($pos, side).$head;
      pos = $pos.pos;
    }
    const el = elementAt(view, pos);
    if (!el) return null;
    const c = view.coordsAtPos(pos, $pos.parentOffset > 0 ? -1 : 1); // geometry-ok: see above
    if (c.bottom <= c.top || el.getClientRects().length === 0) return null; // geometry-ok: see above
    const clip = clipOf(el, view.dom);
    if (c.left < clip.left - 1 || c.left > clip.right + 1) return null;
    return { x: c.left, y: c.top, width: 0, height: c.bottom - c.top, rtl: isRtl(el) };
  } catch {
    return null; // the page is between two states: the next change measures again
  }
}

/** The cells between two of them, from one corner to the other, and the caret in the last one. */
export function cellAreas(
  view: EditorView,
  from: number,
  to: number,
): { readonly caret: Area | null; readonly range: readonly Area[] } {
  const [a, b] = [view.nodeDOM(from), view.nodeDOM(to)];
  const table = a instanceof Element ? a.closest("table") : null;
  if (!(a instanceof Element && b instanceof Element && table?.contains(b)))
    return { caret: null, range: [] };
  const p = a.getBoundingClientRect(); // geometry-ok: see above
  const q = b.getBoundingClientRect(); // geometry-ok: see above
  const clip = clipOf(table, view.dom);
  const [top, bottom] = [Math.min(p.top, q.top) - 1, Math.max(p.bottom, q.bottom) + 1];
  const [left, right] = [Math.min(p.left, q.left) - 1, Math.max(p.right, q.right) + 1];
  const range: Area[] = [];
  for (const cell of table.querySelectorAll("td, th")) {
    const r = cell.getBoundingClientRect(); // geometry-ok: see above
    if (r.top < top || r.bottom > bottom || r.left < left || r.right > right) continue;
    const x = Math.max(r.left, clip.left);
    const width = Math.min(r.right, clip.right) - x;
    if (width > 0) range.push({ x, y: r.top, width, height: r.height, rtl: false, cell: true });
  }
  return { caret: caretArea(view, to + 1), range };
}

/**
 * The boxes of a person's selection. Text is measured letter run by letter run (never by the boxes of its blocks), and
 * only on and near the screen: somebody may have selected a whole book.
 */
export function selectionAreas(
  view: EditorView,
  from: number,
  to: number,
): { readonly areas: readonly Area[]; readonly cut: boolean } {
  const areas: Area[] = [];
  let cut = false;
  if (to <= from) return { areas, cut };
  const height = view.dom.ownerDocument.defaultView?.innerHeight ?? 0;
  const visible = (el: Element): boolean => {
    const box = el.getBoundingClientRect(); // geometry-ok: see above
    const near = box.bottom > -height && box.top < 2 * height;
    cut ||= !near;
    return near;
  };
  view.state.doc.nodesBetween(from, to, (node, pos) => {
    const el = view.nodeDOM(pos);
    if (!(el instanceof HTMLElement)) return !node.isLeaf;
    if (!visible(el)) return false;
    if (node.isTextblock) {
      textAreas(view, node, pos, from, to, el, areas);
      return false;
    }
    if (node.isAtom && pos >= from && pos + node.nodeSize <= to) {
      const { x, y, width, height: h } = el.getBoundingClientRect(); // geometry-ok: see above
      if (width > 0) areas.push({ x, y, width, height: h, rtl: false, whole: true });
      return false;
    }
    return true;
  });
  return { areas, cut };
}

function textAreas(
  view: EditorView,
  node: ProseNode,
  pos: number,
  from: number,
  to: number,
  el: HTMLElement,
  out: Area[],
): void {
  const start = Math.max(from, pos + 1);
  const end = Math.min(to, pos + node.nodeSize - 1);
  const clip = clipOf(el, view.dom);
  if (end <= start) {
    // An empty line inside the selection shows a sliver, as in any text field.
    const at = node.content.size === 0 && to > pos + 1 ? caretArea(view, pos + 1) : null;
    if (at) out.push({ ...at, x: at.rtl ? at.x - 6 : at.x, width: 6 });
    return;
  }
  const [a, b] = [view.domAtPos(start), view.domAtPos(end)];
  const range = el.ownerDocument.createRange();
  range.setStart(a.node, a.offset);
  range.setEnd(b.node, b.offset);
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const run = el.ownerDocument.createRange();
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    if (!range.intersectsNode(text)) continue;
    run.selectNodeContents(text);
    if (text === a.node) run.setStart(text, a.offset);
    if (text === b.node) run.setEnd(text, b.offset);
    const rects = run.getClientRects(); // geometry-ok: see above
    for (const r of rects) {
      // geometry-ok: see above
      const x = Math.max(r.left, clip.left);
      const right = Math.min(r.right, clip.right);
      if (right - x > 0.5)
        join(out, { x, y: r.top, width: right - x, height: r.height, rtl: false });
    }
  }
}

/** Runs that touch on one line are one box: two transparent boxes on each other would show a seam. */
function join(out: Area[], next: Area): void {
  const last = out[out.length - 1];
  const sameLine =
    last &&
    !last.whole &&
    !last.cell &&
    Math.abs(last.y + last.height / 2 - next.y - next.height / 2) < 4;
  if (!last || !sameLine || next.x > last.x + last.width + 1 || last.x > next.x + next.width + 1) {
    out.push(next);
    return;
  }
  const x = Math.min(last.x, next.x);
  const y = Math.min(last.y, next.y);
  out[out.length - 1] = {
    x,
    y,
    width: Math.max(last.x + last.width, next.x + next.width) - x,
    height: Math.max(last.y + last.height, next.y + next.height) - y,
    rtl: false,
  };
}
