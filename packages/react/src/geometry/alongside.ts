import type { VirtualElement } from "@floating-ui/dom";

/** The air a popover keeps from its anchor and from the edge of the window. */
const AIR = 14;

/**
 * An anchor that also spans the vertical extent of another overlay that stays up beside it (the selection toolbar
 * next to the link popover): a popover placed above or below clears both, and keeps the anchor's own horizontal place.
 * Where `own`, the popover, fits neither above nor below the two, the other one steps aside (`data-aside`).
 * Geometry lives here; only the lazily loaded popover imports it.
 */
export function alongside(
  anchor: VirtualElement,
  other: () => Element | null,
  own: () => Element | null,
): VirtualElement {
  return {
    ...anchor,
    getBoundingClientRect: () => {
      const r = anchor.getBoundingClientRect();
      const bar = other();
      const b = bar?.getBoundingClientRect();
      if (!bar || !b) return r;
      const top = Math.min(r.top, b.top);
      const bottom = Math.max(r.bottom, b.bottom);
      const need = (own()?.getBoundingClientRect().height ?? 0) + AIR;
      const height = bar.ownerDocument.defaultView?.visualViewport?.height ?? Infinity;
      const aside = need > AIR && top < need && height - bottom < need;
      bar.toggleAttribute("data-aside", aside);
      return aside ? r : { ...r, top, bottom, y: top, height: bottom - top };
    },
  };
}
