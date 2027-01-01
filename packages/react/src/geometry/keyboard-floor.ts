import { layoutHeight } from "./viewport.ts";

/** How far (px) the floor reaches: up under the bar, and down behind the glass of the keyboard. */
const UP = 36;
const DOWN = 224;

/**
 * Keep `el`, a piece of the page in `root`, at the lower edge of the layout while the page moves; it begins `up` above it.
 * Returns the cleanup.
 */
export function followLayoutEdge(
  el: HTMLElement,
  root: HTMLElement,
  win: Window,
  up: number = UP,
): () => void {
  let x = 0;
  let y = 0;
  const place = (): void => {
    // Boxes count from the top of the visible part here, and the layout began above it.
    const from = layoutHeight(win) - (win.visualViewport?.offsetTop ?? 0) - up;
    const page = root.ownerDocument.documentElement.getBoundingClientRect();
    // Counted from where it is now: what it is placed against is the page's own affair (`root` need not be positioned).
    const now = el.getBoundingClientRect();
    y += from - now.top;
    x += page.left - now.left;
    el.style.top = `${y}px`;
    el.style.left = `${x}px`;
    el.style.width = `${page.width}px`;
    // Never past the end of the page: it would grow.
    el.style.height = `${Math.max(0, Math.min(up + DOWN, page.bottom - from))}px`;
  };
  el.style.top = el.style.left = "0";
  place();
  const vv = win.visualViewport;
  win.addEventListener("scroll", place, { passive: true });
  vv?.addEventListener("scroll", place);
  vv?.addEventListener("resize", place);
  return () => {
    win.removeEventListener("scroll", place);
    vv?.removeEventListener("scroll", place);
    vv?.removeEventListener("resize", place);
  };
}
