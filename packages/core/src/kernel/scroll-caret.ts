import { repairCaretBoxes } from "./bidi-caret.ts";
import type { EditorView } from "./pm.ts";

/** The room the host keeps free around the caret: a sticky header on top, a docked toolbar and the keyboard below. */
export interface CaretMargin {
  readonly top: number;
  readonly bottom: number;
}

/** A box in viewport coordinates. */
interface Box {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

/** The gap kept between the caret and the edge of whatever scrolls. */
const GAP = 5;

/** The views already taken over (mounting twice must not stack two holds that undo each other's scrolling). */
// module-state-ok: keyed by view, holds nothing alive
const installed = new WeakSet<EditorView>();

const SCROLLS = /auto|scroll|overlay/;

/** A length of a `scroll-padding-*` property in px (`auto` and anything unparsable is 0). */
const padding = (style: CSSStyleDeclaration, side: "top" | "bottom"): number => {
  const v = Number.parseFloat(style.getPropertyValue(`scroll-padding-${side}`));
  return Number.isFinite(v) ? v : 0;
};

/**
 * Take over "scroll the selection into view" from ProseMirror (EC-BHV-21). The caret scrolls only when it leaves the
 * safe area of a scroller, by the least amount that brings it back, and never to the middle: typing never makes the
 * page jump. Every scrolling ancestor is handled in turn, innermost first (a table's wrapper, a panel, the page). A
 * scroller's safe area is its box less a small gap and its own CSS `scroll-padding` (the standard way for a page to name
 * the height of its sticky header); the page's also less the host's {@link CaretMargin} (docked toolbar, keyboard).
 * Fetched after mount: until it arrives ProseMirror's own scrolling (a 5 px gap) is in force.
 */
export function installCaretScroll(view: EditorView, margin: () => CaretMargin): void {
  if (installed.has(view)) return;
  installed.add(view);
  repairCaretBoxes(view);
  const release = holdNativeScroll(view);
  view.setProps({
    handleScrollToSelection(v) {
      release(); // the selection is synced: from here the scrolling is ours, not the browser's
      scrollCaretIntoView(v, margin());
      return true;
    },
  });
}

/** What the editor itself keeps in sight over its text: its toolbar at the top, the counts at the foot. */
function kept(editor: Element, win: Window): { top: number; bottom: number } {
  let top = 0;
  let bottom = 0;
  for (const el of editor.children) {
    const above = el.matches(".satrain-toolbar");
    if (!above && !el.matches(".satrain-status")) continue;
    if (win.getComputedStyle(el).position !== "sticky") continue;
    const height = el.getBoundingClientRect().height; // geometry-ok: how much of the text it covers
    if (above) top += height;
    else bottom += height;
  }
  return { top, bottom };
}

function scrollCaretIntoView(view: EditorView, margin: CaretMargin): void {
  const win = view.dom.ownerDocument.defaultView;
  if (!win) return;
  const sel = view.state.selection;
  const node = "node" in sel ? view.nodeDOM(sel.from) : null;
  const caret = (): Box => {
    if (node instanceof win.HTMLElement) return node.getBoundingClientRect(); // geometry-ok: scrolling the caret into view needs the scrollers' own boxes
    const c = view.coordsAtPos(sel.head); // geometry-ok: scrolling the caret into view needs the scrollers' own boxes
    const box = { top: c.top, bottom: c.bottom, left: c.left, right: c.right };
    return inTable(view.domAtPos(sel.head).node, box);
  };
  const root = view.dom.ownerDocument.documentElement;
  // It sticks to the nearest box that scrolls around the editor, and only there.
  let over = { top: 0, bottom: 0 };
  for (let el: Element | null = view.dom.parentElement; el; el = el.parentElement) {
    const style = win.getComputedStyle(el);
    if (style.position === "fixed") return; // a fixed box does not move with the page
    if (el === root) break;
    if (el.classList.contains("satrain-editor")) over = kept(el, win);
    const y = SCROLLS.test(style.overflowY) && el.scrollHeight > el.clientHeight; // geometry-ok: scrolling the caret into view needs the scrollers' own boxes
    const x = SCROLLS.test(style.overflowX) && el.scrollWidth > el.clientWidth; // geometry-ok: scrolling the caret into view needs the scrollers' own boxes
    if (!x && !y) continue;
    const r = el.getBoundingClientRect(); // geometry-ok: scrolling the caret into view needs the scrollers' own boxes
    const top = r.top + el.clientTop;
    const left = r.left + el.clientLeft;
    const safe: Box = {
      top: top + GAP + padding(style, "top") + over.top,
      bottom: top + el.clientHeight - GAP - padding(style, "bottom") - over.bottom, // geometry-ok: scrolling the caret into view needs the scrollers' own boxes
      left: left + GAP,
      right: left + el.clientWidth - GAP, // geometry-ok: scrolling the caret into view needs the scrollers' own boxes
    };
    const [dx, dy] = delta(caret(), safe);
    if ((y && dy) || (x && dx))
      el.scrollBy({ left: x ? dx : 0, top: y ? dy : 0, behavior: "instant" });
    if (y) over = { top: 0, bottom: 0 };
  }
  const rootStyle = win.getComputedStyle(root);
  // What is on the screen: less than the page's own box under a keyboard or a pinch. Two things differ in Safari while the
  // keyboard is open: `innerHeight` follows the visible part, so the box is measured on the element that scrolls, and
  // boxes are counted from the top of the visible part, not of the layout (`pageTop - scrollY` tells which).
  const page = view.dom.ownerDocument.scrollingElement ?? root;
  const height = page.clientHeight || win.innerHeight; // geometry-ok: the page's own box
  const eye = win.visualViewport;
  const top = eye ? eye.pageTop - win.scrollY : 0;
  const left = eye ? eye.pageLeft - win.scrollX : 0;
  const pageEnd = height - (eye?.offsetTop ?? 0) + top; // geometry-ok: the visible part of the page
  const safe: Box = {
    top: Math.max(margin.top + padding(rootStyle, "top"), top + GAP) + over.top,
    bottom: Math.min(
      pageEnd - Math.max(margin.bottom, GAP) - padding(rootStyle, "bottom") - over.bottom,
      top + (eye?.height ?? height) - GAP,
    ),
    left: left + GAP,
    right: left + (eye?.width ?? win.innerWidth) - GAP,
  };
  const [dx, dy] = delta(caret(), safe);
  if (dx || dy) win.scrollBy({ left: dx, top: dy, behavior: "instant" });
}

/**
 * The header row of a long table stays at the top of the page (EC-TBL-15): a caret below it needs room for the header
 * too, and one in it is where its row is once the table itself has gone by.
 */
function inTable(at: Node, caret: Box): Box {
  const el = at.nodeType === 1 ? (at as Element) : at.parentElement; // as-ok: checked by its type
  const table = el?.closest("table");
  const head = table?.rows[0];
  if (!table || !head || head.querySelector(":scope > td")) return caret;
  const row = head.getBoundingClientRect(); // geometry-ok: the row's own place, whatever is drawn over the page
  if (!head.contains(at)) return { ...caret, top: caret.top - row.height };
  const { bottom } = table.getBoundingClientRect(); // geometry-ok: as above
  return caret.bottom > bottom ? { ...caret, top: row.top, bottom: row.bottom } : caret;
}

/** How far to scroll (right, down) so `caret` is inside `safe`: zero when it already is. A tall caret keeps its top. */
function delta(caret: Box, safe: Box): readonly [number, number] {
  let dy = 0;
  if (caret.top < safe.top) dy = caret.top - safe.top;
  else if (caret.bottom > safe.bottom)
    dy = Math.min(caret.bottom - safe.bottom, caret.top - safe.top);
  let dx = 0;
  if (caret.left < safe.left) dx = caret.left - safe.left;
  else if (caret.right > safe.right)
    dx = Math.min(caret.right - safe.right, caret.left - safe.left);
  return [whole(dx), whole(dy)];
}

/** Whole pixels, away from zero: Safari drops the fraction of a scroll position, and the caret stayed that much short. */
const whole = (n: number): number => (n < 0 ? Math.floor(n) : Math.ceil(n));

const NAVIGATION = /^(Arrow(Up|Down|Left|Right)|Page(Up|Down)|Home|End)$/;
/** How long after a navigation key the browser's own scrolling is held back. */
const HOLD_MS = 300;

/**
 * Chromium recenters the page when a navigation key moves the caret out of view, and ignores `scroll-padding` while
 * doing it. Moving the caret by key therefore holds every scroller where it was until ProseMirror has synced the new
 * selection, whose scroll (above) then brings the caret back by the least amount. Only scrolls that happen straight
 * after a navigation key are held; the listener lives for those few milliseconds only. Safari recenters too, but tells
 * of the scroll only after the selection was synced: the release therefore puts back what has moved by then.
 *
 * On a Mac these four keys move the page and leave the caret where it is, unless Shift or Option is down: held back, they
 * shook the page and did nothing (EC-BHV-41).
 */
function holdNativeScroll(view: EditorView): () => void {
  const dom = view.dom;
  const doc = dom.ownerDocument;
  const win = doc.defaultView;
  let stop: (() => void) | null = null;
  let putBack: (() => void) | null = null;
  if (!win) return () => undefined;
  const mac = /Mac|iP/.test(win.navigator.platform);
  dom.addEventListener(
    "keydown",
    (event) => {
      if (!NAVIGATION.test(event.key)) return;
      stop?.();
      if (mac && !event.shiftKey && !event.altKey && !event.key.startsWith("Arrow")) return;
      const held = new Map<EventTarget, readonly [number, number]>();
      held.set(doc, [win.scrollX, win.scrollY]);
      for (let el = dom.parentElement; el; el = el.parentElement)
        if (scrolls(el)) held.set(el, [el.scrollLeft, el.scrollTop]);
      let restoring = false;
      const restore = (at: EventTarget): void => {
        const was = held.get(at);
        if (!was) return;
        const el = at instanceof win.Element ? at : null;
        const x = el ? el.scrollLeft : win.scrollX;
        const y = el ? el.scrollTop : win.scrollY;
        if (x !== was[0] || y !== was[1])
          (el ?? win).scrollTo({ left: was[0], top: was[1], behavior: "instant" });
      };
      const onScroll = (e: Event): void => {
        if (restoring) return;
        const at = e.target === doc.documentElement ? doc : e.target;
        if (!at || !held.has(at)) return;
        restoring = true;
        restore(at);
        win.requestAnimationFrame(() => {
          restoring = false;
        });
      };
      const timer = win.setTimeout(() => stop?.(), HOLD_MS);
      doc.addEventListener("scroll", onScroll, { capture: true, passive: true });
      putBack = () => {
        for (const at of held.keys()) restore(at);
      };
      stop = () => {
        win.clearTimeout(timer);
        doc.removeEventListener("scroll", onScroll, { capture: true });
        stop = null;
        putBack = null;
      };
    },
    { capture: true, passive: true },
  );
  return () => {
    putBack?.();
    stop?.();
  };
}

/** Is `el` a box that scrolls (or is scrolled)? */
const scrolls = (el: Element): boolean =>
  el.scrollTop > 0 || el.scrollLeft > 0 || el.scrollHeight > el.clientHeight; // geometry-ok: the scrollers' own boxes
