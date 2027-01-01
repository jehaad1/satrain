import type { VirtualElement } from "@floating-ui/dom";
import type { SatrainEditor } from "@satrain/core";
import { scrollerOf } from "./use-anchored.ts";
import { readViewport } from "./viewport.ts";

/** Air between the line and what stands below it. */
const GAP = 8;
/** The grabber a phone hangs below the end of marked text. */
const GRABBER = 16;

/** Room under the document while a list stands over the end of the page (`mobile.css`). */
const ROOM = "--satrain-list-room";

/**
 * How much of this room is not under the editor yet. Where the page goes on below it, all of it is there, and nothing on
 * the page has to move.
 */
export function roomLeft(root: HTMLElement, room: number): number {
  const win = root.ownerDocument.defaultView;
  const box = scrollerOf(root);
  const end = root.getBoundingClientRect().bottom;
  const below = box
    ? box.scrollHeight - box.scrollTop - (end - box.getBoundingClientRect().top)
    : root.ownerDocument.documentElement.scrollHeight - (win?.scrollY ?? 0) - end;
  return Math.max(0, Math.ceil(room - below));
}

/** How far the page, or the box the editor scrolls in, could get shorter without moving. */
function spareBelow(root: HTMLElement): number {
  const box = scrollerOf(root) ?? root.ownerDocument.documentElement;
  return box.scrollHeight - box.clientHeight - box.scrollTop;
}

/**
 * The last lines of a document can only rise above `el` when there is room under them. It is made when the line of
 * `anchor` is covered. Returns what ends it: the room goes with the list if nothing moves by that, and otherwise stays
 * until the text is left, so that the page does not jump back with every list that closes.
 */
export function roomBelow(
  root: HTMLElement,
  anchor: Parameters<typeof clearAbove>[0],
  el: HTMLElement,
  keyboard: number,
): () => void {
  const had = root.style.getPropertyValue(ROOM) !== "";
  if (!had && anchor.getBoundingClientRect().bottom + GAP <= restingTop(el)) return () => undefined;
  const leaveText = (e: FocusEvent): void => {
    if (!(e.relatedTarget instanceof Node && root.contains(e.relatedTarget))) giveBack();
  };
  const giveBack = (): void => {
    root.style.removeProperty(ROOM);
    root.removeEventListener("focusout", leaveText);
  };
  if (!had) root.addEventListener("focusout", leaveText);
  const room = roomLeft(root, el.offsetHeight + keyboard + GAP * 4);
  root.style.setProperty(ROOM, `${room}px`);
  return () => {
    if (spareBelow(root) >= room) giveBack();
  };
}

/**
 * The upper edge of `el`, a box docked to the end of what is visible, once it has come to rest. With the keyboard open
 * Safari tells of a scroll first, then moves its visible part, and our box follows last: a look in between found it too
 * high and scrolled the line away. So its place is worked out from the visible part, not only measured.
 */
function restingTop(el: HTMLElement): number {
  const now = el.getBoundingClientRect().top;
  const win = el.ownerDocument.defaultView;
  const vv = win?.visualViewport;
  if (!vv) return now;
  const inset = Number.parseFloat(el.style.getPropertyValue("--satrain-keyboard-inset"));
  const air = Number.parseFloat(win.getComputedStyle(el).bottom) - inset;
  const end = Math.max(0, vv.pageTop - win.scrollY) + readViewport(win).height;
  return Math.max(now, end - air - el.offsetHeight || 0); // no number without a docked box
}

/** Scroll what holds `anchor` until it is clear above `el` (a fixed box), if it is not already. */
export function clearAbove(
  anchor: Element | Pick<VirtualElement, "getBoundingClientRect" | "contextElement">,
  el: HTMLElement,
  behavior: "instant" | "smooth" = "instant",
): void {
  const win = el.ownerDocument.defaultView;
  const by = Math.ceil(anchor.getBoundingClientRect().bottom + GAP - restingTop(el));
  if (by <= 0) return;
  const holder = "getAttribute" in anchor ? anchor : anchor.contextElement;
  const box = holder ? scrollerOf(holder) : null;
  const inside = box ? Math.min(by, box.scrollHeight - box.clientHeight - box.scrollTop) : 0;
  if (inside > 0) box?.scrollBy({ top: inside, behavior });
  if (by > inside) win?.scrollBy({ top: by - inside, behavior });
}

/**
 * Move `anchor` above the sheet of a phone that is coming up. The sheet still rises, so its place is worked out from its
 * height. A short page has nothing to scroll: it gets room under it for as long as the sheet is open, and goes back when
 * that goes. Returns what ends it.
 *
 * @since 0.1.0
 */
export function clearAboveSheet(anchor: HTMLElement, sheet: HTMLElement): () => void {
  const win = anchor.ownerDocument.defaultView;
  const root = anchor.closest<HTMLElement>(".satrain-root");
  if (!win || !root) return () => undefined;
  const air = Number.parseFloat(win.getComputedStyle(sheet).bottom) || 0;
  const { top, bottom } = anchor.getBoundingClientRect();
  const by = Math.min(
    Math.ceil(bottom + GAP - (win.innerHeight - air - sheet.offsetHeight)),
    Math.floor(top - GAP), // never out of the screen at the top
  );
  if (by <= 0) return () => undefined;
  const page = anchor.ownerDocument.documentElement;
  const box = scrollerOf(anchor);
  const inside = box ? Math.min(by, box.scrollHeight - box.clientHeight - box.scrollTop) : 0;
  const under = page.scrollHeight - win.innerHeight - win.scrollY;
  const made = by - inside > under && !root.style.getPropertyValue(ROOM);
  if (made) root.style.setProperty(ROOM, `${Math.ceil(by - inside - under)}px`);
  if (inside > 0) box?.scrollBy({ top: inside, behavior: "instant" });
  if (by > inside) win.scrollBy({ top: by - inside, behavior: "instant" });
  return () => {
    if (made) root.style.removeProperty(ROOM);
  };
}

/**
 * Keep the line of `anchor` clear above `el` for as long as it is open: a part of the page that arrives late, a picture
 * that gets its height or a scroll nobody made by hand moves the line back under it. Somebody who scrolls with a finger
 * or a wheel is left alone until the next thing is typed. Returns what ends it.
 */
export function keepClearAbove(
  anchor: Parameters<typeof clearAbove>[0],
  el: HTMLElement,
  root: HTMLElement,
): () => void {
  const win = el.ownerDocument.defaultView;
  if (!win) return () => undefined;
  let byHand = false;
  const look = (): void => {
    if (!byHand) clearAbove(anchor, el);
  };
  const hand = (e: Event): void => {
    if (!e.composedPath().includes(el)) byHand = true;
  };
  const typed = (): void => {
    byHand = false;
    look();
  };
  look();
  const sizes = new ResizeObserver(look);
  sizes.observe(root);
  sizes.observe(root.ownerDocument.documentElement);
  const often = { capture: true, passive: true } as const;
  win.addEventListener("touchmove", hand, often);
  win.addEventListener("wheel", hand, often);
  win.addEventListener("scroll", look, often);
  root.addEventListener("input", typed);
  return () => {
    sizes.disconnect();
    win.removeEventListener("touchmove", hand, often);
    win.removeEventListener("wheel", hand, often);
    win.removeEventListener("scroll", look, often);
    root.removeEventListener("input", typed);
  };
}

/**
 * Glide until the line with the caret, or the end of what is marked with its grabber, is clear above `el`. More than fits
 * there (all of a page is marked) is left where it is.
 */
export function clearCaretAbove(view: SatrainEditor["tiptap"]["view"], el: HTMLElement): void {
  const { head, empty, from } = view.state.selection;
  const c = view.coordsAtPos(head);
  const below = empty ? 0 : GRABBER;
  if (!empty && c.bottom + below - view.coordsAtPos(from).top > restingTop(el)) return;
  const box = new DOMRect(c.left, c.top, c.right - c.left, c.bottom - c.top + below);
  clearAbove({ contextElement: view.dom, getBoundingClientRect: () => box }, el, "smooth");
}

/** Move the page down until `el` is no longer under `panel`, which stands at the top; nothing when it is clear of it. */
export function clearOf(el: Element, panel: HTMLElement): void {
  const a = el.getBoundingClientRect();
  const b = panel.getBoundingClientRect();
  if (a.bottom < b.top || a.top > b.bottom || a.right < b.left || a.left > b.right) return;
  const by = Math.ceil(a.top - b.bottom - GAP * 2);
  (scrollerOf(el) ?? el.ownerDocument.defaultView)?.scrollBy({ top: by });
}
