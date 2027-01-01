import { fixedShift } from "./fixed-shift.ts";

/**
 * Keep `el` (fixed, in the portal host) inside one side of `target`, halfway up, wherever the page goes. Unlike a menu
 * it never looks for a better side: it is a part of that side, and out of sight with it. Returns the cleanup.
 */
export function pinToSide(el: HTMLElement, target: Element, side: "left" | "right"): () => void {
  const win = el.ownerDocument.defaultView;
  const place = (): void => {
    const box = target.getBoundingClientRect();
    const host = el.closest<HTMLElement>(".satrain-portal");
    const shift = host ? fixedShift(host) : { x: 0, y: 0 };
    const x = side === "right" ? box.right - el.offsetWidth : box.left;
    const middle = (box.top + box.bottom) / 2;
    el.style.transform = `translate(${x + shift.x}px, ${middle + shift.y - el.offsetHeight / 2}px)`;
    // The docked bar of a phone lies over the page.
    const bar = host?.querySelector(".satrain-mobile-toolbar")?.getBoundingClientRect();
    const floor = bar?.height ? bar.top : (win?.innerHeight ?? 0);
    el.toggleAttribute("data-ready", target.isConnected && middle > 0 && middle < floor);
  };
  place();
  const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
  sizes?.observe(target);
  const vv = win?.visualViewport;
  win?.addEventListener("scroll", place, { capture: true, passive: true });
  win?.addEventListener("resize", place);
  vv?.addEventListener("scroll", place);
  vv?.addEventListener("resize", place);
  return () => {
    sizes?.disconnect();
    win?.removeEventListener("scroll", place, true);
    win?.removeEventListener("resize", place);
    vv?.removeEventListener("scroll", place);
    vv?.removeEventListener("resize", place);
  };
}
