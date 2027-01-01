import type { Placement, VirtualElement } from "@floating-ui/dom";
import { visibleEnd } from "./fixed-shift.ts";

/** Room to keep free at each edge of the window. */
export interface Room {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** Where an overlay goes, and how tall it may be there. */
export interface FirstPlace {
  readonly x: number;
  readonly y: number;
  readonly placement: Placement;
  readonly height: number;
}

type Side = "top" | "bottom" | "left" | "right";

const clamp = (value: number, low: number, high: number): number =>
  Math.max(low, Math.min(value, Math.max(low, high)));

/**
 * The place of an overlay before the library that keeps it there has loaded (EC-OVL-12): beside its anchor, on the
 * other side when there is no room, inside the window. The same arithmetic as the library for the common case, so that
 * nothing moves when it takes over.
 */
export function placeFirst(
  anchor: Element | VirtualElement,
  floating: HTMLElement,
  options: {
    readonly placement: Placement;
    readonly gap: number | ((placement: Placement) => number);
    readonly room: Room;
    readonly least: number;
  },
): FirstPlace {
  const { room, least } = options;
  const win = floating.ownerDocument.defaultView;
  const [width, height] = [win?.innerWidth ?? 0, visibleEnd(win)];
  const at = anchor.getBoundingClientRect();
  const { offsetWidth: w, offsetHeight: h } = floating;
  let [side, align] = options.placement.split("-") as [Side, "start" | "end" | undefined]; // as-ok: a Placement is one
  const free: Record<Side, number> = {
    top: at.top - room.top,
    bottom: height - room.bottom - at.bottom,
    left: at.left - room.left,
    right: width - room.right - at.right,
  };
  const across = side === "top" || side === "bottom";
  const other = { top: "bottom", bottom: "top", left: "right", right: "left" } as const;
  const gapOf = (s: Side): number =>
    typeof options.gap === "number"
      ? options.gap
      : options.gap((align ? `${s}-${align}` : s) as Placement); // as-ok: built from a Placement
  if ((across ? h : w) + gapOf(side) > free[side] && free[other[side]] > free[side])
    side = other[side];
  const gap = gapOf(side);
  const tall = across
    ? Math.max(least, free[side] - gap)
    : Math.max(least, height - room.top - room.bottom);
  const shown = Math.min(h, tall);
  const rtl = win?.getComputedStyle(floating).direction === "rtl";
  let [x, y] = [0, 0];
  if (across) {
    y = side === "bottom" ? at.bottom + gap : at.top - gap - shown;
    const left = align === undefined ? null : (align === "start") !== rtl;
    x = left === null ? at.left + at.width / 2 - w / 2 : left ? at.left : at.right - w;
  } else {
    x = side === "right" ? at.right + gap : at.left - gap - w;
    y =
      align === undefined
        ? at.top + at.height / 2 - shown / 2
        : align === "start"
          ? at.top
          : at.bottom - shown;
  }
  return {
    x: clamp(x, room.left, width - room.right - w),
    y: clamp(y, room.top, height - room.bottom - shown),
    placement: (align ? `${side}-${align}` : side) as Placement, // as-ok: built from a Placement
    height: tall,
  };
}
