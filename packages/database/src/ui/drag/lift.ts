import { rectOf } from "@satrain/react";
import type { PressPoint } from "../press-drag.ts";
import { slideMs, springFrames } from "./motion.ts";

/** A copy of a dragged item under the pointer. */
export interface Lift {
  readonly move: (at: PressPoint) => void;
  /** Let go: the copy flies to where the item is now (or fades when it is nowhere), then the item shows itself. */
  readonly settle: (target: () => Element | null | undefined) => void;
}

/** The views whose look an item takes from them, not from its own classes. */
const VIEWS = ".satrain-db-gallery, .satrain-db-board";
/** As fast as a throw may be when the copy is let go (px per ms), and how long the hand must rest for none (ms). */
const FASTEST = 1.6;
const RESTED = 80;

const speed = (px: number, ms: number): number =>
  Math.max(-FASTEST, Math.min(FASTEST, px / Math.max(8, ms)));

/** A copy of the view around `el` that takes no room: the copy inside it keeps its look. */
function shellOf(el: HTMLElement): HTMLElement | null {
  const view = el.closest<HTMLElement>(VIEWS);
  if (!view) return null;
  const shell = el.ownerDocument.createElement("div");
  shell.className = view.className;
  shell.style.cssText = view.style.cssText;
  shell.style.display = "contents";
  shell.setAttribute("aria-hidden", "true");
  return shell;
}

/** Attributes that make the copy look like the real one to code that searches for it, or to assistive technology. */
const IDENTITY = ["id", "data-row", "data-index", "data-cell", "data-id", "tabindex", "role"];

/**
 * Lift a copy of `el` off the page: it follows the pointer from the spot where it was pressed, over everything else.
 * The copy lives in the overlay host, so no scroller cuts it; `within` cuts it on purpose to what could be seen of an
 * item wider than its scroller.
 */
export function lift(
  el: HTMLElement,
  host: HTMLElement | null,
  press: PressPoint,
  within?: HTMLElement | null,
  /** The copy is no taller than this (px). */
  tallest: number = Number.POSITIVE_INFINITY,
): Lift {
  if (!host) return { move: () => undefined, settle: () => undefined };
  const box = rectOf(el);
  const copy = el.cloneNode(true) as HTMLElement; // as-ok: a clone has the type of its source
  for (const node of [copy, ...copy.querySelectorAll<HTMLElement>("*")])
    for (const name of IDENTITY) node.removeAttribute(name);
  copy.classList.add("satrain-db-lift");
  copy.setAttribute("aria-hidden", "true");
  copy.inert = true;
  // It grows a little around the spot where it is held.
  copy.style.transformOrigin = `${press.x - box.left}px ${press.y - box.top}px`;
  // Physical, like the pointer: in right to left the logical start is the far edge of the window.
  Object.assign(copy.style, {
    left: "0px",
    right: "auto",
    top: "0px",
    bottom: "auto",
    width: `${box.width}px`,
    height: `${Math.min(box.height, tallest)}px`,
    ...(box.height > tallest ? { overflow: "hidden" } : {}),
  });
  const seen = within ? rectOf(within) : null;
  if (seen && (box.left < seen.left || box.right > seen.right))
    copy.style.clipPath = `inset(0 ${Math.max(0, box.right - seen.right)}px 0 ${Math.max(0, seen.left - box.left)}px)`;
  const at = { x: box.left, y: box.top, vx: 0, vy: 0, since: 0 };
  const place = (): void => {
    copy.style.translate = `${at.x}px ${at.y}px`;
  };
  place();
  const shell = shellOf(el);
  shell?.append(copy);
  const whole = shell ?? copy;
  host.append(whole);
  return {
    move: (p) => {
      const x = box.left + p.x - press.x;
      const y = box.top + p.y - press.y;
      if (x === at.x && y === at.y) return;
      const now = performance.now();
      const ms = now - at.since;
      Object.assign(at, { x, y, vx: speed(x - at.x, ms), vy: speed(y - at.y, ms), since: now });
      place();
    },
    settle: (target) => {
      const ms = slideMs(host);
      const win = el.ownerDocument.defaultView;
      const rests = performance.now() - at.since > RESTED;
      if (!win || ms < 1 || typeof copy.animate !== "function") {
        whole.remove();
        return;
      }
      // The frame after next: the views have drawn the item in its new place by then.
      win.requestAnimationFrame(() => {
        const goal = target();
        // A drag that was called off sends its place back too: the copy flies to where that ends, not to where it is.
        for (const slide of goal?.closest("[data-slide]")?.getAnimations() ?? []) slide.cancel();
        const to = goal ? rectOf(goal) : null;
        const rest = goal ? win.getComputedStyle(goal).boxShadow : "none";
        goal?.setAttribute("data-landing", "");
        if (to)
          copy.animate(
            springFrames(
              {
                x: at.x - to.left,
                y: at.y - to.top,
                vx: rests ? 0 : at.vx,
                vy: rests ? 0 : at.vy,
              },
              ms,
              { x: to.left, y: to.top },
            ),
            { duration: ms, fill: "forwards" },
          );
        const flight = copy.animate(
          [{}, to ? { scale: "1", rotate: "0deg", boxShadow: rest } : { opacity: 0 }],
          { duration: ms, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "forwards" },
        );
        const end = (): void => {
          goal?.removeAttribute("data-landing");
          whole.remove();
        };
        flight.onfinish = end;
        flight.oncancel = end;
      });
    },
  };
}
