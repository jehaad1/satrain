import type { SatrainEditor } from "@satrain/core";
import { placeBlocks, selectBlocks } from "@satrain/core/engine";
import { AUTOSCROLL_ZONE, autoscrollStep, scrollParent } from "../geometry/autoscroll.ts";
import {
  type Dragged,
  type DropMemo,
  type DropTarget,
  findDropTarget,
} from "../geometry/drop-target.ts";
import { flowOf } from "../geometry/flow-of.ts";
import { rectOf } from "../geometry/rect.ts";
import { withAllMessages } from "../i18n/all-messages.ts";
import type { EditorIcons } from "../ui/icon.tsx";
import { chosenBlocks } from "./chosen-blocks.ts";
import { createDragLook, type DragLook } from "./drag-look.ts";
import { signOfBlock } from "./drag-sign.ts";

/** What the engine needs from its surroundings. */
export interface DragDeps {
  readonly editor: SatrainEditor;
  /** Where ghost and indicator are mounted (the overlay portal host). */
  readonly host: HTMLElement;
  readonly rtl: boolean;
  /** The host's own icons. */
  readonly icons?: EditorIcons | undefined;
  readonly announce: (message: string) => void;
  /** Pointer released without dragging: the grip was clicked. */
  readonly onClick: () => void;
  /** The press has become a drag. */
  readonly onStart?: () => void;
  /** Called when the session ends for any reason. */
  readonly onEnd: () => void;
  /**
   * The lowest line (viewport y) of the page a block can be dropped on, when a toolbar is docked over its end. A drag
   * that starts on that toolbar neither scrolls nor drops until the pointer has reached the text.
   */
  readonly floor?: () => number;
}

/** Lifecycle: pressed → armed (threshold or long-press) → dragging → drop | canceled. */
export type DragPhase = "pressed" | "dragging" | "done";

/** Handle to a running drag session (tests and the keyboard path can cancel it). */
export interface DragSession {
  readonly phase: DragPhase;
  cancel(reason: string): void;
}

// module-state-ok: immutable timing constants (docs/internals/behaviors.md §9)
const THRESHOLD = { mouse: 4, other: 8 } as const;
const LONG_PRESS_MS = 250;
/** Held this long over a closed toggle, a drag opens it. */
const OPEN_TOGGLE_MS = 600;
/** The longest wait for the click that follows a tap. */
const TAP_CLICK_MS = 350;

/** Copy instead of move: Option on a Mac, Alt or Control elsewhere (Control-click is a right click on a Mac). */
const wantsCopy = (e: { altKey: boolean; ctrlKey: boolean }): boolean =>
  e.altKey || (e.ctrlKey && !/Mac|iP(hone|ad|od)/.test(navigator.platform));

/** Start tracking a pointer press on a block grip. */
export function startBlockDrag(event: PointerEvent, id: string, deps: DragDeps): DragSession {
  const { editor, host } = deps;
  const { tiptap } = editor;
  const doc = host.ownerDocument;
  const win = doc.defaultView ?? window;
  const threshold = event.pointerType === "mouse" ? THRESHOLD.mouse : THRESHOLD.other;
  const startX = event.clientX;
  const startY = event.clientY;
  const grip = event.currentTarget as HTMLElement | null;
  const root = tiptap.view.dom.closest<HTMLElement>(".satrain-root");
  let phase: DragPhase = "pressed";
  let lastX = startX;
  let lastY = startY;
  let copy = wantsCopy(event);
  let dragged: Dragged | null = null;
  let target: DropTarget | null = null;
  const memo: DropMemo = { gap: -1, x: startX, since: 0 };
  // The gap the person aimed at is a block id, not a place on screen: when the page changes under the drag (a remote edit,
  // an AI run, an image loading above) the pointer is read against where that block went (EC-DND-10).
  let seen = tiptap.state.doc;
  let anchorTop = 0;
  let shift = 0;
  /** The selection before the drag: a canceled one leaves no trace. */
  const before = tiptap.state.selection.getBookmark();
  const beforeDoc = tiptap.state.doc;
  let look: DragLook | null = null;
  let frame = 0;
  let lastTime = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let scroller: HTMLElement | null = null;
  /** How far the page was scrolled when the drag began: a canceled one puts that back too. */
  let scrolled = 0;
  const scrollerOf = (): Element | null => scroller ?? doc.scrollingElement;
  let over: { readonly id: string; readonly since: number } | null = null;
  const opened = new Set<string>();
  /** The pointer has been over the text, clear of the docked toolbar's edge: the page may scroll toward it now. */
  let entered = deps.floor === undefined;
  /** Where the block was grabbed, until the pointer has been clear of the edges. */
  let from: number | undefined = startY;
  const floor = (): number => deps.floor?.() ?? win.innerHeight;

  const listeners: [string, EventListener, boolean][] = [];
  const listen = (type: string, fn: (e: never) => void, capture = true): void => {
    listeners.push([type, fn as EventListener, capture]);
    win.addEventListener(type, fn as EventListener, capture);
  };
  const toggleOpen = (toggleId: string): void => {
    const ref = editor.blocks.get(toggleId as never);
    if (ref) editor.commands.toggleOpen?.(ref.pos + 1);
  };
  const finish = (home?: { left: number; top: number } | null): void => {
    if (phase === "done") return;
    phase = "done";
    gone();
    clearTimeout(timer);
    win.cancelAnimationFrame(frame);
    tiptap.off("beforeTransaction", settle);
    for (const [type, fn, capture] of listeners) win.removeEventListener(type, fn, capture);
    try {
      grip?.releasePointerCapture(event.pointerId);
    } catch {
      /* capture already released */
    }
    look?.end(home);
    doc.documentElement.classList.remove("satrain-dragging", "satrain-copying");
    root?.removeAttribute("data-dragging");
    delete host.dataset["dropState"];
    deps.onEnd();
  };
  const sourceEl = (): HTMLElement | null =>
    dragged ? (tiptap.view.nodeDOM(dragged.from) as HTMLElement | null) : null;
  const cancel = (reason: string): void => {
    if (phase === "done") return;
    const dragging = phase === "dragging";
    const el = reason === "unmount" ? null : sourceEl();
    finish(el ? rectOf(el) : null);
    if (!dragging || reason === "unmount") return;
    for (const toggleId of opened) toggleOpen(toggleId);
    if (reason === "escape") scrollerOf()?.scrollTo({ top: scrolled, behavior: "instant" });
    if (tiptap.state.doc === beforeDoc)
      tiptap.view.dispatch(tiptap.state.tr.setSelection(before.resolve(beforeDoc)));
    deps.announce(withAllMessages(editor.t).t("dnd.cancelled"));
  };

  const arm = (): void => {
    if (phase !== "pressed") return;
    dragged = chosenBlocks(editor, id);
    if (!dragged) {
      cancel("block-gone");
      return;
    }
    phase = "dragging";
    deps.onStart?.();
    clearTimeout(timer);
    doc.documentElement.classList.add("satrain-dragging");
    // The dragged blocks are the selected ones: they are marked as such, dimmed by the root's state.
    root?.setAttribute("data-dragging", "");
    look = createDragLook(
      host,
      sourceEl(),
      dragged.ids.length,
      deps.rtl,
      event.pointerType === "touch",
      dragged.ids.length === 1 ? signOfBlock(editor, dragged.from, deps.icons) : null,
    );
    tiptap.view.dispatch(selectBlocks(tiptap.state, dragged));
    scroller = scrollParent(tiptap.view.dom);
    scrolled = scrollerOf()?.scrollTop ?? 0;
    lastTime = performance.now();
    tiptap.on("beforeTransaction", settle);
    draw();
    frame = win.requestAnimationFrame(tick);
  };

  const blockEl = (blockId: string): Element | null =>
    tiptap.view.dom.querySelector(`[data-id="${CSS.escape(blockId)}"]`);
  /** The gap under the pointer, followed through changes of the page; `null` when the block it was next to is gone. */
  const aim = (x: number, y: number): DropTarget | null | "gone" => {
    const now = tiptap.state.doc;
    if (now !== seen) {
      seen = now;
      dragged = chosenBlocks(editor, id);
      if (!dragged) return "gone";
      if (target?.targetId) {
        if (!editor.blocks.get(target.targetId as never)) return "gone";
        const at = blockEl(target.targetId);
        if (at) shift += rectOf(at).top - anchorTop;
      }
    }
    const next =
      dragged && y <= floor()
        ? findDropTarget(editor, x, y + shift, dragged, deps.rtl, memo)
        : null;
    const el = next?.targetId ? blockEl(next.targetId) : null;
    if (el) anchorTop = rectOf(el).top;
    return next;
  };

  /** A closed toggle the pointer rests on opens, so a block can be put anywhere in it. */
  const rest = (now: number): void => {
    const on = target?.toggle ?? null;
    if (on !== over?.id) over = on ? { id: on, since: now } : null;
    else if (over && now - over.since > OPEN_TOGGLE_MS) {
      opened.add(over.id);
      toggleOpen(over.id);
      over = null;
    }
  };
  /** The page is about to change: what is aimed at is what the pointer is on now, not what it was on a frame ago. */
  const settle = (): void => {
    if (phase !== "dragging" || tiptap.state.doc !== seen) return;
    const now = aim(lastX, lastY);
    if (now !== "gone") target = now;
  };
  /** One layout pass per frame: where it would land, the line, the copy. */
  const draw = (): boolean => {
    const aimed = aim(lastX, lastY);
    if (aimed === "gone") {
      cancel("target-gone");
      return false;
    }
    target = aimed;
    const shown = target && (copy || !target.at.noop) ? target : null;
    look?.aim(shown ? shown.line : null);
    look?.copying(copy);
    look?.follow(lastX, lastY);
    doc.documentElement.classList.toggle("satrain-copying", copy);
    host.dataset["dropState"] = target ? "valid" : "none";
    return true;
  };
  const tick = (now: number): void => {
    if (phase !== "dragging" || !dragged) return;
    const dt = now - lastTime;
    lastTime = now;
    const bottom = floor();
    if (lastY < bottom - AUTOSCROLL_ZONE) entered = true;
    // Below the window the page goes on scrolling, as everywhere; down on the bar of a phone it rests.
    const resting = deps.floor !== undefined && lastY > bottom;
    if (entered && !resting && !autoscrollStep(scroller, win, lastY, dt, bottom, from))
      from = undefined;
    if (!draw()) return;
    rest(now);
    frame = win.requestAnimationFrame(tick);
  };

  const onMove = (e: PointerEvent): void => {
    if (e.pointerId !== event.pointerId) return;
    lastX = e.clientX;
    lastY = e.clientY;
    copy = wantsCopy(e);
    if (phase === "pressed") {
      const moved = Math.hypot(lastX - startX, lastY - startY);
      // The grip is made for dragging (it never scrolls the page: `touch-action: none`), so a finger or a pen that moves
      // it past the threshold starts the drag at once, like a mouse; holding still arms it too (the long-press below).
      if (moved > threshold) arm();
    } else if (phase === "dragging") e.preventDefault();
  };
  const click = (): void => {
    if (phase === "done") return;
    finish();
    deps.onClick();
  };
  /**
   * After a finger lifts, the browser still sends the click of that tap. What the tap opens takes the grip away (the
   * docked toolbar goes with the focus), and that click would land on the text behind it and move the caret: wait for it.
   */
  const tapped = (): void => {
    clearTimeout(timer);
    if (event.pointerType !== "touch" || !grip) {
      click();
      return;
    }
    grip.addEventListener("click", click, { once: true });
    timer = setTimeout(click, TAP_CLICK_MS);
  };
  const onUp = (e: PointerEvent): void => {
    if (e.pointerId !== event.pointerId) return;
    if (phase === "pressed") {
      tapped();
      return;
    }
    if (phase !== "dragging" || !dragged) {
      finish();
      return;
    }
    copy = wantsCopy(e);
    // Resolve the target at the release point, then drop in exactly one transaction.
    const final = aim(e.clientX, e.clientY);
    // The block the line pointed at was removed meanwhile: nothing moves, and it is said.
    const tr =
      final && final !== "gone" && dragged
        ? placeBlocks(tiptap.state, dragged, final.at, copy)
        : null;
    if (final === "gone" || !tr) {
      cancel(final === "gone" ? "target-gone" : "same-place");
      return;
    }
    const { ids } = dragged;
    if (final?.into) toggleOpen(final.into); // changes no position, so the transaction above still fits
    const at = look?.place();
    if (at) flowOf(editor)?.launch(copy ? [] : ids, at);
    finish();
    const was = tiptap.state.doc;
    tiptap.view.dispatch(tr);
    const landed = tiptap.state.selection.from;
    for (const toggleId of opened) {
      const ref = editor.blocks.get(toggleId as never);
      const size = ref ? (tiptap.state.doc.nodeAt(ref.pos)?.nodeSize ?? 0) : 0;
      if (ref && !(landed > ref.pos && landed < ref.pos + size)) toggleOpen(toggleId);
    }
    editor.focus();
    if (tiptap.state.doc !== was)
      deps.announce(
        withAllMessages(editor.t).t(copy ? "dnd.copied" : "dnd.moved", { count: ids.length }),
      );
  };
  const onCancel = (e?: Event): void => {
    if (e instanceof PointerEvent && e.pointerId !== event.pointerId) return;
    cancel("pointer-cancel");
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      cancel("escape");
      return;
    }
    if (e.key === "Alt" || e.key === "Control") {
      e.preventDefault(); // Alt alone would open the menu of the browser
      copy = wantsCopy(e);
    }
  };

  // The app may close the page while the button is down: the cursor and the listeners belong to the window.
  const gone = editor.on("destroy", () => cancel("unmount"));
  listen("selectstart", (e: Event) => e.preventDefault());
  listen("pointermove", onMove);
  listen("pointerup", onUp);
  listen("pointercancel", onCancel);
  listen("keydown", onKey);
  listen("keyup", onKey);
  // A second button during a drag sends no pointer event of its own; the right one means "never mind".
  listen("mousedown", (e: MouseEvent) => {
    if (e.button !== 0) onCancel();
  });
  listen("contextmenu", (e: MouseEvent) => {
    if (phase === "dragging") e.preventDefault();
  });
  listen("blur", () => onCancel(), false);
  try {
    grip?.setPointerCapture(event.pointerId);
  } catch {
    /* synthetic events have no active pointer */
  }
  if (event.pointerType !== "mouse") timer = setTimeout(arm, LONG_PRESS_MS);
  return {
    get phase() {
      return phase;
    },
    cancel,
  };
}
