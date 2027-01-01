/**
 * What to add to a point of the viewport (a pointer, a measured box) to draw there with `position: fixed` inside `host`,
 * the portal host. Nothing in most browsers. On an iPhone the page moves under an open keyboard or a zoomed view and takes
 * everything fixed with it, so the same numbers mean another place.
 */
export function fixedShift(host: HTMLElement): { readonly x: number; readonly y: number } {
  const { left, top } = host.getBoundingClientRect();
  return { x: -left, y: -top };
}

/**
 * How far the visible part has moved over what `position: fixed` hangs in, where the browser measures boxes from the
 * visible part (Safari with an open keyboard or a zoomed view). Zero in every browser that measures from the fixed one.
 */
export function visibleDrift(win: Window | null): { readonly x: number; readonly y: number } {
  const vv = win?.visualViewport;
  if (!win || !vv) return { x: 0, y: 0 };
  const whole = (n: number): number => (Math.abs(n) < 1 ? 0 : n); // rounding, not a move
  return {
    x: whole(vv.offsetLeft + win.scrollX - vv.pageLeft),
    y: whole(vv.offsetTop + win.scrollY - vv.pageTop),
  };
}

/** Where the visible part ends at the bottom, in the numbers boxes are measured in. */
export function visibleEnd(win: Window | null): number {
  const vv = win?.visualViewport;
  return vv ? vv.offsetTop - visibleDrift(win).y + vv.height : (win?.innerHeight ?? 0);
}
