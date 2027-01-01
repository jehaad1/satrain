import type { SatrainEditor } from "@satrain/core";
import { rootOf } from "./dom-root.ts";
import { flowOf } from "./flow-of.ts";
import { type HandleFit, handleAnchor, handleFit } from "./handle-anchor.ts";
import { blockCovers, type HoverSeed, handleTargetAt, isModifier } from "./hover-zone.ts";
import { rectOf } from "./rect.ts";

// module-state-ok: immutable timing constants (docs/internals/behaviors.md §9)
const HOVER_IN_MS = 80;
const HOVER_OUT_MS = 150;
/** From one block's row to the next: quick enough to follow the pointer, slow enough not to flicker on the way. */
const HOVER_SWITCH_MS = 40;
/** The page has come to rest when it has not scrolled for this long. */
const SCROLLED_MS = 100;
/** A tap that shows the handle may scroll the caret into view (the soft keyboard opening): that is no reason to hide. */
const TAP_SCROLL_MS = 600;

/** Controls laid over the page: a pointer over one points at it, not at the line under it. */
// module-state-ok: immutable selector
const OTHER_UI =
  "button, a[href], input, textarea, select, [role=menu], [role=listbox], [role=dialog], [role=toolbar], [contenteditable=true]";

/** Air between the handle and the text it belongs to (the tint of a selected block starts 6 px before its text); a table's row grips (14 px, 3 px off the table) need their own. */
// module-state-ok: immutable geometry constants
const GAP = { text: 7, table: 19, slim: 3 } as const;

/** How far (px) the pointer on a handle may be from the middle of the line the handle stands for. */
const BESIDE = 22;

/** The block a handle stands beside. */
export interface Hovered {
  readonly id: string;
  readonly el: HTMLElement;
  readonly type: string;
  readonly fit: Exclude<HandleFit, "none">;
  /** Between two columns it is narrow and close to its words: the other half of the gap is for the line that moves them. */
  readonly slim: boolean;
}

/** A place in the window. */
interface Point {
  readonly x: number;
  readonly y: number;
}

/** What {@link attachHandleHover} needs from the handle that is drawn. */
export interface HandleHoverDeps {
  readonly editor: SatrainEditor;
  readonly root: HTMLElement;
  readonly rtl: boolean;
  /** The pointer as it was seen while this code was loading. */
  readonly seed: HoverSeed | undefined;
  /** The handle as it is drawn now. */
  readonly row: () => HTMLElement | null;
  /** Its menu is open: the handle stays with its block, pressed, whatever the pointer does meanwhile. */
  readonly held: () => boolean;
  readonly show: (block: Hovered | null) => void;
}

/** The running rule of which block has the handle. */
export interface HandleHover {
  /** The block a press on the handle takes: the one beside the pointer now, `null` when there is none any more. */
  pressed(at: { readonly clientX: number; readonly clientY: number }): Hovered | null;
  /** Put the handle beside this block (`null`: take it away). */
  put(block: Hovered | null): void;
  /** While blocks are dragged nothing is hovered; afterward the pointer is wherever the drag ended. */
  pause(on: boolean): void;
  /** Something changed that no event tells of (its menu closed): look again where the pointer is. */
  again(): void;
  destroy(): void;
}

/** The distance between a handle and the block it belongs to. */
export const gapOf = (type: string, slim = false): number =>
  type === "table" ? GAP.table : slim ? GAP.slim : GAP.text;

/** The element the pointer is over, also when the editor lives in a shadow tree. */
function topAt(root: HTMLElement, { x, y }: Point): Element | null {
  const top = root.ownerDocument.elementFromPoint(x, y);
  const tree = rootOf(root);
  return top?.shadowRoot && top.shadowRoot === tree ? tree.elementFromPoint(x, y) : top;
}

/**
 * Which block has the handle (EC-HND-04, 09 to 12): the one under the pointer. It is asked again whenever the answer can
 * have changed, not only when the pointer moves: after an edit by anybody, when moving blocks have come to rest, after a
 * scroll, when something above gets another height, when a drag or the menu ends. While somebody types there is no
 * handle until the pointer moves. One measurement per frame.
 */
export function attachHandleHover(deps: HandleHoverDeps): HandleHover {
  const { editor, root, rtl, seed } = deps;
  const body = root.querySelector<HTMLElement>(".satrain-editor-body") ?? root;
  const doc = root.ownerDocument;
  const win = doc.defaultView ?? window;
  /** Where the mouse is; nothing for a finger, after it left the window, or before it came. */
  let at: Point | null = seed?.at ?? null;
  /** Where it was when a key was pressed: until it leaves this point the person is typing. */
  let typedAt: Point | null = seed?.typed ? at : null;
  let shown: Hovered | null = null;
  /** The block a show is scheduled for. */
  let pending: string | null = null;
  let showing: ReturnType<typeof setTimeout> | undefined;
  let hiding: ReturnType<typeof setTimeout> | undefined;
  let resting: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let changed = false;
  let paused = false;
  let tappedAt = 0;

  const usable = (): boolean => !paused && !deps.held() && editor.isEditable && editor.isMounted;
  const put = (block: Hovered | null): void => {
    pending = null;
    clearTimeout(showing);
    clearTimeout(hiding);
    if (!block && !shown) return;
    shown = block;
    deps.show(block);
  };
  const hideLater = (): void => {
    pending = null;
    clearTimeout(showing);
    clearTimeout(hiding);
    if (shown) hiding = setTimeout(() => deps.held() || put(null), HOVER_OUT_MS);
  };
  const describe = (id: string, el: HTMLElement, type: string): Hovered | null => {
    const slim = el.closest(".satrain-column + .satrain-column") !== null;
    const free = handleFit(handleAnchor(el, type, rtl), el, gapOf(type, slim), rtl);
    // Between two columns there is room for the grip; "+" would lie on the last words of the column before.
    const fit = free === "row" && slim ? "grip" : free;
    return fit === "none" ? null : { id, el, type, fit, slim };
  };
  const blockAt = ({ x, y }: Point): Hovered | null => {
    const { view } = editor.tiptap;
    const entry = handleTargetAt(view, body, x, y, rtl);
    const el = entry ? view.nodeDOM(entry.pos) : null;
    const id: unknown = entry?.node.attrs["id"];
    return entry && el instanceof HTMLElement && typeof id === "string"
      ? describe(id, el, entry.node.type.name)
      : null;
  };
  /** The shown block as it is now: an edit can have given it another element or another type, or removed it. */
  const fresh = (block: Hovered): Hovered | null => {
    const ref = editor.blocks.get(block.id as never);
    const el = ref ? editor.tiptap.view.nodeDOM(ref.pos) : null;
    return ref && el instanceof HTMLElement && el.isConnected
      ? describe(block.id, el, ref.type)
      : null;
  };
  /** Whether the handle at this height still stands beside its block. */
  const beside = (block: Hovered, y: number): boolean => {
    if (!block.el.isConnected) return false;
    const line = handleAnchor(block.el, block.type, rtl).getBoundingClientRect();
    return Math.abs((line.top + line.bottom) / 2 - y) <= BESIDE;
  };

  /** On the way from the words of a block to its handle: that strip can lie over another column (EC-HND-14). */
  const traveling = (block: Hovered, { x, y }: Point): boolean => {
    const row = deps.row();
    if (!row || !block.el.isConnected) return false;
    const box = rectOf(row);
    const start = handleAnchor(block.el, block.type, rtl).getBoundingClientRect().x;
    const [from, to] = rtl ? [start, box.right] : [box.left, start];
    return x >= from && x <= to && y >= box.top - 4 && y <= box.bottom + 4;
  };

  const show = (block: Hovered, now: boolean): void => {
    clearTimeout(hiding);
    if (block.id === shown?.id) {
      // Back on the shown block before a switch to another one fired: it stays.
      pending = null;
      clearTimeout(showing);
      if (now) put(block); // measured again: the block may stand elsewhere
      return;
    }
    if (now && shown) {
      put(block);
      return;
    }
    if (block.id === pending) return;
    pending = block.id;
    clearTimeout(showing);
    showing = setTimeout(() => put(fresh(block)), shown ? HOVER_SWITCH_MS : HOVER_IN_MS);
  };
  /** Look where the pointer is; `now`: the page changed under it, so a handle that is wrong is put right at once. */
  const look = (now: boolean): void => {
    if (!usable()) return;
    if (typedAt) return;
    if (!at) {
      if (now && shown) put(fresh(shown));
      return;
    }
    const top = topAt(root, at);
    if (shown && top && deps.row()?.contains(top) && beside(shown, at.y)) {
      // On the handle: it stays with its block, whatever row it overlaps.
      clearTimeout(hiding);
      clearTimeout(showing);
      pending = null;
      if (now) put(fresh(shown));
      return;
    }
    if (shown && traveling(shown, at)) {
      clearTimeout(hiding);
      clearTimeout(showing);
      pending = null;
      return;
    }
    const covered =
      top && !root.contains(top) && !deps.row()?.contains(top) && top.closest(OTHER_UI) !== null;
    const block = covered ? null : blockAt(at);
    if (block) show(block, now);
    else hideLater();
  };
  const flush = (): void => {
    win.cancelAnimationFrame(frame);
    frame = 0;
    // Moving blocks are not where they are seen: the flow says when they have come to rest. Until then the handle is
    // away, as in a scroll: it would slide off with its line, and then jump back to the pointer.
    if (changed && flowOf(editor)?.running()) {
      if (shown && at && !paused && !deps.held()) put(null);
      return;
    }
    const now = changed;
    changed = false;
    try {
      look(now);
    } catch {
      // Hover is cosmetic: an environment without hit testing (jsdom) must never take the editor down.
    }
  };
  const soon = (): void => {
    if (!frame) frame = win.requestAnimationFrame(flush);
  };
  const again = (): void => {
    changed = true;
    soon();
  };

  // Hover is read on the whole document, not only over the text: the gutter where the handle sits and the space past
  // the column's end are outside the editor's own box, and leaving that box must not hide a handle the pointer is
  // still beside, or traveling to.
  const onMove = (e: PointerEvent): void => {
    if (e.pointerType === "touch") return;
    // Safari sends moves for a mouse that lies still when the text under it changes: while typing they mean nothing.
    if (e.clientX === typedAt?.x && e.clientY === typedAt.y) return;
    typedAt = null;
    at = { x: e.clientX, y: e.clientY };
    if (e.buttons === 0) soon(); // else selecting text, or pressing
  };
  // Touch has no hover: a tap on a block shows its handle (beside it, for as long as nothing is typed), so blocks can
  // be moved and opened by finger too. A press that moves is a scroll, not a tap.
  let press: (Point & { readonly at: number }) | null = null;
  const onDown = (e: PointerEvent): void => {
    const finger = e.pointerType === "touch";
    if (finger) at = null;
    press = finger ? { x: e.clientX, y: e.clientY, at: Date.now() } : null;
  };
  const onUp = (e: PointerEvent): void => {
    if (e.pointerType !== "touch") {
      if (at) soon(); // the text was selected: the pointer rests where it was let go
      return;
    }
    const from = press;
    press = null;
    if (!from || !usable()) return;
    if (Math.hypot(e.clientX - from.x, e.clientY - from.y) >= 10 || Date.now() - from.at >= 500)
      return;
    tappedAt = Date.now();
    typedAt = null;
    try {
      const block = blockAt({ x: e.clientX, y: e.clientY });
      if (block) show(block, false);
      else hideLater();
    } catch {
      // See `flush`.
    }
  };
  // The pointer left the window (no element took it over). Safari says so too at the end of a drag, of a mouse that has
  // not moved: one that leaves has moved.
  const onOut = (e: PointerEvent): void => {
    if (e.pointerType === "touch" || e.relatedTarget) return;
    if (e.clientX === at?.x && e.clientY === at.y) return;
    at = null;
    hideLater();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (isModifier(e)) return; // held for what the mouse does next (a copy is dragged with Alt)
    typedAt = at ?? typedAt;
    put(null);
  };
  // A scroll moves the text under a still pointer: the handle would stay with a block the pointer has left, or ride it
  // up under the page's header. It goes, and comes back beside whatever is under the pointer when the page rests.
  const onScroll = (e: Event): void => {
    // Only a scroll that moves this editor counts (the page, or a scroller around the editor): a sidebar or a chat
    // panel scrolling beside it, or a menu scrolling inside its own list, leaves the handle alone.
    const moved = e.target === doc || (e.target instanceof Node && e.target.contains(root));
    if (paused || !moved || Date.now() - tappedAt < TAP_SCROLL_MS) return;
    if (!deps.held()) put(null);
    clearTimeout(resting);
    resting = setTimeout(again, SCROLLED_MS);
  };
  const onTransaction = ({ transaction }: { transaction: { docChanged: boolean } }): void => {
    // A rebuilt element (a task ticked, a block retyped) is followed before the next paint: a handle anchored to a
    // detached one would jump to the window's corner.
    if (shown && !shown.el.isConnected) {
      const block = fresh(shown);
      if (block || !deps.held()) put(block);
    }
    if (!transaction.docChanged) return;
    again();
    // Seen beside its block: it must not ride along with it for a frame (while typing there is none to move).
    if (shown) flush();
  };

  win.addEventListener("scroll", onScroll, { capture: true, passive: true });
  doc.addEventListener("pointermove", onMove, { passive: true });
  doc.addEventListener("pointerout", onOut);
  body.addEventListener("pointerdown", onDown);
  body.addEventListener("pointerup", onUp);
  root.addEventListener("keydown", onKey, true);
  editor.tiptap.on("transaction", onTransaction as never);
  const settled = flowOf(editor)?.onSettled(again);
  // Fonts, pictures, a banner of the page: whatever changes a height above the pointer moves the lines under it.
  const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(again);
  sizes?.observe(body);
  sizes?.observe(doc.body);
  soon();

  return {
    pressed({ clientX, clientY }) {
      const now = shown && fresh(shown);
      if (now && beside(now, clientY)) return now;
      const there = blockAt({ x: clientX, y: clientY });
      return there ?? (now && blockCovers(rectOf(now.el), clientY) ? now : null);
    },
    put,
    pause(on) {
      paused = on;
      if (on) {
        pending = null;
        clearTimeout(showing);
        clearTimeout(hiding);
      } else again();
    },
    again,
    destroy() {
      win.removeEventListener("scroll", onScroll, { capture: true });
      doc.removeEventListener("pointermove", onMove);
      doc.removeEventListener("pointerout", onOut);
      body.removeEventListener("pointerdown", onDown);
      body.removeEventListener("pointerup", onUp);
      root.removeEventListener("keydown", onKey, true);
      editor.tiptap.off("transaction", onTransaction as never);
      settled?.();
      sizes?.disconnect();
      win.cancelAnimationFrame(frame);
      clearTimeout(showing);
      clearTimeout(hiding);
      clearTimeout(resting);
    },
  };
}
