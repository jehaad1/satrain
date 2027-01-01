import { rectOf } from "./rect.ts";

/** Is one of the elements that match `selector` inside `root` at least partly in the window? */
export function anyOnScreen(root: HTMLElement, selector: string): boolean {
  const win = root.ownerDocument.defaultView;
  if (!win) return false;
  return [...root.querySelectorAll(selector)].some((el) => {
    const { top, bottom, height } = rectOf(el);
    return height > 0 && bottom > 0 && top < win.innerHeight;
  });
}
