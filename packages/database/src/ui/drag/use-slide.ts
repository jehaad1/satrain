import { rectOf } from "@satrain/react";
import { useLayoutEffect, useRef } from "react";
import { type Motion, type Slide, slideFrom, slideMs } from "./motion.ts";

interface Place {
  readonly x: number;
  readonly y: number;
}

/** An item that comes from farther up or down than this does not slide in: it would only streak across. */
const FAR = 900;
const AT_REST: Motion = { x: 0, y: 0, vx: 0, vy: 0 };

/** Slide every item whose place changed since the last time, starting from where the eye last saw it. */
function slideAll(
  root: HTMLElement,
  items: readonly HTMLElement[],
  placeOf: (el: HTMLElement) => Place,
  known: Map<string, Place>,
  running: WeakMap<Element, Slide>,
  animate: boolean,
): void {
  const next = new Map<string, Place>();
  const moves: { el: HTMLElement; from: Motion }[] = [];
  // First what is still moving is taken off its slide, then everything is measured, then everything moves.
  const left = new Map<HTMLElement, Motion>();
  for (const el of items) {
    const slide = running.get(el);
    const rest = slide?.now();
    if (!slide || !rest) continue;
    left.set(el, rest);
    slide.stop();
  }
  for (const el of items) {
    const key = el.dataset["slide"] ?? "";
    const now = placeOf(el);
    next.set(key, now);
    const was = known.get(key);
    // The open place of a dragged item is simply where it is: the item itself is in the air, and lands there.
    if (!animate || !was || el.hasAttribute("data-lifted")) continue;
    const rest = left.get(el) ?? AT_REST;
    const from = { ...rest, x: was.x - now.x + rest.x, y: was.y - now.y + rest.y };
    if (Math.abs(from.x) > 0.5 || Math.abs(from.y) > 0.5) moves.push({ el, from });
  }
  known.clear();
  for (const [key, place] of next) known.set(key, place);
  if (moves.length === 0) return;
  const ms = slideMs(root);
  for (const { el, from } of moves) {
    if (Math.abs(from.y) > FAR) continue;
    const slide = slideFrom(el, from, ms);
    if (slide) running.set(el, slide);
  }
}

/**
 * Items with `data-slide` slide to their new place when their order changes (a sort, a filter, a move, room being made
 * for a dragged one) and never while the view scrolls. `placed`: the items are positioned by their inline style, which
 * is read instead of the layout, so a scroll costs nothing. `unit`: the measure all places depend on (row height,
 * width of the view); when it changes everything is simply where it is.
 */
export function useSlide(
  root: HTMLElement | null,
  unit: string,
  options: { readonly placed: boolean; readonly rtl: boolean },
): void {
  const known = useRef(new Map<string, Place>());
  const running = useRef(new WeakMap<Element, Slide>());
  const lastUnit = useRef(unit);
  const { placed, rtl } = options;
  useLayoutEffect(() => {
    if (!root) return;
    const items = [...root.querySelectorAll<HTMLElement>("[data-slide]")];
    const px = (v: string): number => Number.parseFloat(v) || 0;
    const origin = placed ? null : rectOf(root);
    const placeOf = (el: HTMLElement): Place => {
      if (!origin)
        return {
          x: px(el.style.insetInlineStart) * (rtl ? -1 : 1),
          y: px(el.style.insetBlockStart),
        };
      const box = rectOf(el);
      return { x: box.left - origin.left + root.scrollLeft, y: box.top - origin.top };
    };
    slideAll(root, items, placeOf, known.current, running.current, lastUnit.current === unit);
    lastUnit.current = unit;
  });
}
