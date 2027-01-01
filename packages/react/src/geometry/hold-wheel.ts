const scrolls = (el: Element): boolean => {
  const tall = el.scrollHeight > el.clientHeight; // geometry-ok: is there anything to scroll
  const wide = el.scrollWidth > el.clientWidth; // geometry-ok: is there anything to scroll
  if (!tall && !wide) return false;
  const cs = el.ownerDocument.defaultView?.getComputedStyle(el);
  const can = (v: string | undefined): boolean => v === "auto" || v === "scroll";
  return (tall && can(cs?.overflowY)) || (wide && can(cs?.overflowX));
};

/**
 * A wheel turned over an open surface never moves the page under it (EC-DBX-87). `overscroll-behavior: contain` does this
 * where something scrolls; Safari ignores it in a box where everything fits, and over what stands beside the list. There
 * the turn ends here. Zooming (a pinch, Ctrl and wheel) stays the browser's.
 */
export function holdWheel(surface: HTMLElement): () => void {
  const wheel = (e: WheelEvent): void => {
    if (e.ctrlKey || !(e.target instanceof Element)) return;
    for (let el: Element | null = e.target; el; el = el === surface ? null : el.parentElement)
      if (scrolls(el)) return;
    e.preventDefault();
  };
  surface.addEventListener("wheel", wheel, { passive: false });
  return () => surface.removeEventListener("wheel", wheel);
}
