import type { Placement, VirtualElement } from "@floating-ui/dom";
import { useEffect, useLayoutEffect, useState } from "react";
import { visibleDrift, visibleEnd } from "./fixed-shift.ts";
import { floatingLibrary, loadFloating, warmFloating } from "./floating.ts";
import { placeFirst } from "./place-first.ts";

function toolbarInset(floating: HTMLElement): number {
  const root = floating.closest(".satrain-root");
  const toolbar = root?.querySelector(".satrain-mobile-toolbar");
  const win = root?.ownerDocument.defaultView;
  if (!toolbar || !win || toolbar.closest(".satrain-root") !== root) return 0;
  const rect = toolbar.getBoundingClientRect();
  if (rect.height === 0) return 0;
  // Floating UI already clips to the visual viewport: reserve only the dock inside that viewport.
  return Math.max(0, visibleEnd(win) - rect.top);
}

function observeToolbar(floating: HTMLElement, update: () => void): () => void {
  const root = floating.closest(".satrain-root");
  if (!root) return () => undefined;
  let toolbar: Element | null = null;
  const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
  const refresh = (): void => {
    const next = root.querySelector(".satrain-mobile-toolbar");
    if (next !== toolbar) {
      resize?.disconnect();
      toolbar = next;
      if (toolbar) resize?.observe(toolbar);
    }
    update();
  };
  // The lazy toolbar can mount after an already positioned menu; a sibling mount is not an anchor resize.
  const mutation = new MutationObserver(refresh);
  mutation.observe(root, { childList: true });
  refresh();
  return () => {
    mutation.disconnect();
    resize?.disconnect();
  };
}

/** Before the library is here: keep the overlay at its anchor while things scroll or change size, and fetch it. */
function followUntilLoaded(
  el: HTMLElement,
  update: () => void,
  arrived: (lib: NonNullable<ReturnType<typeof floatingLibrary>>) => void,
): () => void {
  const win = el.ownerDocument.defaultView;
  let live = true;
  loadFloating().then(
    (m) => {
      if (live) arrived(m);
    },
    () => undefined, // offline: the next overlay asks again, and this one stays where it is
  );
  const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
  resize?.observe(el);
  win?.addEventListener("scroll", update, true);
  win?.addEventListener("resize", update);
  win?.visualViewport?.addEventListener("scroll", update);
  return () => {
    live = false;
    resize?.disconnect();
    win?.removeEventListener("scroll", update, true);
    win?.removeEventListener("resize", update);
    win?.visualViewport?.removeEventListener("scroll", update);
  };
}

/** Options for {@link useAnchored}. */
export interface AnchoredOptions {
  readonly placement?: Placement;
  /** Distance (px) from the anchor; a function may keep a different one on each side (stable identity, please). */
  readonly offset?: number | ((placement: Placement) => number);
  readonly padding?: number;
  /** Match the floating width to the anchor (menus). */
  readonly matchWidth?: boolean;
  /**
   * Keep it inside the anchor's scrolling box, not only the window: an app's bar above the scroller must not be
   * covered by a control of a block scrolled under it (the block handle).
   */
  readonly withinScroller?: boolean;
  /** Never drawn over its anchor (words being typed or edited): with little room it gets shorter and scrolls. */
  readonly beside?: boolean;
  /** Not drawn while its anchor is scrolled out of the window (else it waits at the edge). */
  readonly hideAway?: boolean;
}

/** The nearest ancestor of `el` that scrolls vertically, or `null`. */
export function scrollerOf(el: Element): Element | null {
  const win = el.ownerDocument.defaultView;
  for (let at = el.parentElement; at; at = at.parentElement) {
    const y = win?.getComputedStyle(at).overflowY ?? "";
    if (y === "auto" || y === "scroll") return at;
  }
  return null;
}

/** Result: where the floating element ended up. */
export interface Anchored {
  readonly x: number;
  readonly y: number;
  readonly placement: Placement;
  readonly ready: boolean;
  /** The anchor's element left the document: the overlay is hidden, and one that can be dismissed should be. */
  readonly detached?: boolean;
}

/**
 * Position a floating element against an anchor (element or virtual element) BEFORE first paint
 * (`useLayoutEffect`), then keep it in place on scroll/resize. Placements are logical (`bottom-start`):
 * they resolve against the floating element's own `dir`.
 */
export function useAnchored(
  anchor: Element | VirtualElement | null,
  floating: HTMLElement | null,
  options: AnchoredOptions = {},
): Anchored {
  const [state, setState] = useState<Anchored>({
    x: 0,
    y: 0,
    placement: options.placement ?? "bottom-start",
    ready: false,
  });
  const {
    placement = "bottom-start",
    offset: gap = 6,
    padding = 8,
    matchWidth = false,
    withinScroller = false,
    beside = false,
    hideAway = false,
  } = options;
  // Placing is a chunk of its own, fetched when the browser is idle after the first editor mounts.
  const [lib, setLib] = useState(floatingLibrary); // the function: read once, at the first render
  useEffect(() => warmFloating(window), []);
  useLayoutEffect(() => {
    const el = floating;
    if (!anchor || !el) return;
    const win = el.ownerDocument.defaultView;
    /** Seen: its anchor is in the window (only asked for with `hideAway`). */
    const seen = (bottom: number): boolean => {
      if (!hideAway) return true;
      // Any line of it: a selection longer than the window has its first line far above, and is still what one works on.
      const boxes = [...(anchor.getClientRects?.() ?? [])];
      const lines = boxes.length > 0 ? boxes : [anchor.getBoundingClientRect()];
      const end = (win?.innerHeight ?? 0) - bottom;
      return lines.some((at) => at.bottom > 0 && at.top < end);
    };
    const cap = (height: number): void => {
      // A list may ask for less than there is (`--satrain-menu-max`): a long one scrolls near the hand.
      el.style.maxBlockSize = `min(${Math.max(beside ? 96 : 160, height)}px, var(--satrain-menu-max, 100vh))`;
    };
    const update = (): void => {
      // An anchor whose element left the document measures as a box at the window's corner: never draw there. The
      // overlay stays hidden (not ready) until its anchor is back in the document.
      const ctxEl = "getAttribute" in anchor ? anchor : anchor.contextElement;
      if (ctxEl && !ctxEl.isConnected) {
        setState((s) => (s.ready || !s.detached ? { ...s, ready: false, detached: true } : s));
        return;
      }
      // The page names its sticky header and footer with `scroll-padding` (EC-OVL-08, as the caret scroll reads it).
      const page = win?.getComputedStyle(el.ownerDocument.documentElement);
      const clipPadding = {
        top: Math.max(padding, Number.parseFloat(page?.scrollPaddingTop ?? "") || 0),
        right: padding,
        bottom:
          Math.max(padding, Number.parseFloat(page?.scrollPaddingBottom ?? "") || 0) +
          toolbarInset(el),
        left: padding,
      };
      if (!lib) {
        if (matchWidth) el.style.minInlineSize = `${anchor.getBoundingClientRect().width}px`;
        const { height, ...place } = placeFirst(anchor, el, {
          placement,
          gap,
          room: clipPadding,
          least: beside ? 96 : 160,
        });
        cap(height);
        // Measured from the visible part, drawn from where `position: fixed` hangs. The library does this by itself.
        const drift = visibleDrift(win);
        place.x += drift.x;
        place.y += drift.y;
        setState({ ...place, ready: seen(clipPadding.bottom), detached: false });
        return;
      }
      const { computePosition, flip, offset, shift, size } = lib;
      const scroller = withinScroller && ctxEl ? scrollerOf(ctxEl) : null;
      const fit = size({
        padding: clipPadding,
        apply({ rects, availableHeight }) {
          if (matchWidth) el.style.minInlineSize = `${rects.reference.width}px`;
          cap(availableHeight);
        },
      });
      void computePosition(anchor, el, {
        placement,
        strategy: "fixed",
        middleware: [
          offset(typeof gap === "number" ? gap : (at) => gap(at.placement)),
          flip({ padding: clipPadding }),
          // Sized before it is shifted, the room is what its own side has, not the whole window.
          ...(beside ? [fit] : []),
          shift({ padding: clipPadding, crossAxis: true }),
          // Only up and down: beside the text a control may hang outside the box that scrolls.
          ...(scroller ? [shift({ padding: clipPadding, boundary: scroller })] : []),
          ...(beside ? [] : [fit]),
        ],
      }).then((pos) => {
        const ready = seen(clipPadding.bottom);
        setState({ x: pos.x, y: pos.y, placement: pos.placement, ready, detached: false });
      });
    };
    update();
    const stop = lib
      ? lib.autoUpdate(anchor, el, update, { animationFrame: false })
      : followUntilLoaded(el, update, setLib);
    const stopToolbar = observeToolbar(el, update);
    return () => {
      stop();
      stopToolbar();
    };
  }, [
    lib,
    anchor,
    floating,
    placement,
    gap,
    padding,
    matchWidth,
    withinScroller,
    beside,
    hideAway,
  ]);
  return state;
}
