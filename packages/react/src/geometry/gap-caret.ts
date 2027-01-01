import type { SatrainEditor } from "@satrain/core";
import { rectOf } from "./rect.ts";

type View = SatrainEditor["tiptap"]["view"];
type Node = View["state"]["doc"];

/** A line that a press between two lines means. */
export interface GapCaret {
  /** The text it is in. */
  readonly from: number;
  readonly to: number;
  /** The place in it nearest to the pointer. */
  readonly at: number;
}

/** Further from the words than this, and the press meant the empty room and not a line. */
const REACH = 40;
/** What a click's place may be off by (px). */
const ROUNDED = 1;
/** A line of code of more characters than this is not measured: the browser's own caret stands. */
const LONGEST = 1000;
/** Side by side, or with a frame of their own: no line of theirs is above or below one outside. */
// module-state-ok: immutable schema vocabulary
const APART: ReadonlySet<string> = new Set(["table", "column", "tableCell", "tableHeader"]);

/** The text right above (`-1`) or below (`1`) a place between blocks; `null` when it is something else. */
function textFrom(doc: Node, pos: number, dir: -1 | 1): number | null {
  let $at = doc.resolve(pos);
  while (!(dir === 1 ? $at.nodeAfter : $at.nodeBefore)) {
    if ($at.depth === 0 || APART.has($at.parent.type.name)) return null;
    $at = doc.resolve(dir === 1 ? $at.after() : $at.before());
  }
  let at = $at.pos;
  let node = dir === 1 ? $at.nodeAfter : $at.nodeBefore;
  if (dir === -1) at -= node?.nodeSize ?? 0;
  while (node && !node.isTextblock) {
    const child: Node | null = dir === 1 ? node.firstChild : node.lastChild;
    if (!child || APART.has(node.type.name) || APART.has(child.type.name)) return null;
    at = dir === 1 ? at + 1 : at + node.nodeSize - 1 - child.nodeSize;
    node = child;
  }
  return node ? at : null;
}

/**
 * The place nearest to `x` on the line of `edge`, the start or the end of a text. Measured character by character: asked
 * for a point in the gap, engines disagree about the place, and asked for one on the line some still give its end.
 */
function acrossFrom(view: View, x: number, edge: number, from: number, to: number): number | null {
  const first = view.coordsAtPos(edge);
  const step = edge === from ? 1 : -1;
  let best = edge;
  let off = Math.abs(first.left - x);
  for (let pos = edge + step; pos >= from && pos <= to; pos += step) {
    if (Math.abs(pos - edge) > LONGEST) return null;
    const c = view.coordsAtPos(pos);
    const middle = (c.top + c.bottom) / 2;
    if (middle < first.top || middle > first.bottom) break;
    if (Math.abs(c.left - x) < off) {
      best = pos;
      off = Math.abs(c.left - x);
    }
  }
  // Never inside a letter made of several characters.
  const $from = view.state.doc.resolve(from);
  const text = $from.parent.textBetween(0, $from.parent.content.size, null, "\ufffc");
  const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  let start = 0;
  for (const letter of letters.segment(text)) {
    if (letter.index > best - from) break;
    start = letter.index;
  }
  return best === to ? to : from + start;
}

/**
 * A press between two lines means the nearer one, at the place across from the pointer. A browser takes the start of the
 * lower block, however far to the right and however close to the upper line the pointer is, and engines differ in it.
 * `null` when the point is on a line, or nowhere near one. A click tells its place in whole pixels, so one just under a
 * line seems to be on its last pixel: that one is measured as well.
 */
export function gapCaret(view: View, x: number, y: number): GapCaret | null {
  const hit = view.posAtCoords({ left: x, top: y });
  if (!hit) return null;
  const { doc } = view.state;
  const $hit = doc.resolve(hit.pos);
  const own = $hit.parent.isTextblock ? $hit.before() : null;
  const lines: { pos: number; box: ReturnType<typeof rectOf> }[] = [];
  const take = (pos: number | null): void => {
    const el = pos === null ? null : view.nodeDOM(pos);
    if (pos === null || !(el instanceof Element)) return;
    const box = rectOf(el);
    if (box.bottom > box.top) lines.push({ pos, box });
  };
  take(textFrom(doc, own ?? hit.pos, -1));
  take(own);
  take(textFrom(doc, own === null ? hit.pos : $hit.after(), 1));
  const away = (r: { top: number; bottom: number }): number =>
    y < r.top ? r.top - y : Math.max(0, y - r.bottom);
  const near = lines.reduce<(typeof lines)[number] | null>(
    (best, l) => (best && away(best.box) <= away(l.box) ? best : l),
    null,
  );
  if (!near) return null;
  const { pos, box: line } = near;
  if (y >= line.top + ROUNDED && y <= line.bottom - ROUNDED) return null;
  if (away(line) > REACH) return null;
  const from = pos + 1;
  const to = pos + (doc.nodeAt(pos)?.nodeSize ?? 2) - 1;
  const at = acrossFrom(view, x, y < (line.top + line.bottom) / 2 ? from : to, from, to);
  return at === null ? null : { from, to, at };
}
