import { rectOf } from "./rect.ts";

// module-state-ok: immutable constants from docs/internals/behaviors.md §9 (autoscroll zone / max speed)
/** How close (px) to an edge a drag starts scrolling toward it. */
export const AUTOSCROLL_ZONE = 80;
const MAX_SPEED = 1.2; // px per ms
/** A slow frame counts as this long at most, so the page never leaps under the pointer. */
const MAX_FRAME_MS = 50;

/** The nearest scrollable ancestor of `el`, or `null` (the window scrolls). */
export function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let node: HTMLElement | null = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight)
      return node;
  }
  return null;
}

/**
 * One autoscroll step for a pointer at viewport `y`: ramps from 0 at 80 px from the scroller's edge to 1.2 px/ms at
 * the edge, so dragging toward the edge scrolls and moving away stops. `floor` is the lowest visible line: the top of a
 * toolbar docked over the page, or the window's bottom.
 *
 * `from` is where the drag was pressed: a block grabbed near an edge does not scroll the page until the pointer heads
 * for that edge. Returns whether the pointer is near an edge; once it is not, the drag forgets `from`.
 */
export function autoscrollStep(
  scroller: HTMLElement | null,
  win: Window,
  y: number,
  dtMs: number,
  floor: number = win.innerHeight,
  from?: number | undefined,
): boolean {
  const box = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: floor };
  /** How deep in the zone the pointer is, from its distance to an edge: 0 outside it, 1 at the edge and beyond. */
  const depth = (distance: number): number =>
    Math.max(0, 1 - Math.max(0, distance) / AUTOSCROLL_ZONE);
  const speed = (-depth(y - box.top) || depth(Math.min(box.bottom, floor) - y)) * MAX_SPEED;
  if (!speed) return false;
  if (from !== undefined && (speed < 0 ? y >= from : y <= from)) return true;
  const by = speed * Math.min(dtMs, MAX_FRAME_MS);
  if (scroller) scroller.scrollTop += by;
  else win.scrollBy(0, by);
  return true;
}

/** How near the side of a wide table a dragged column scrolls it (px), and how fast at most (px per frame). */
const SIDE_ZONE = 40;
const SIDE_SPEED = 14;

/** Scroll a wide table sideways while a column is held near its edge. */
export function scrollSideways(wrapper: HTMLElement | null, x: number): boolean {
  if (!wrapper || wrapper.scrollWidth <= wrapper.clientWidth) return false;
  const box = rectOf(wrapper);
  const depth = (distance: number): number => Math.max(0, 1 - Math.max(0, distance) / SIDE_ZONE);
  const speed = (depth(box.right - x) - depth(x - box.left)) * SIDE_SPEED;
  if (Math.abs(speed) < 0.5) return false;
  const before = wrapper.scrollLeft;
  wrapper.scrollLeft += speed;
  return wrapper.scrollLeft !== before;
}
