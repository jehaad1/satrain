import { loadFloating } from "./floating.ts";

/**
 * Calls `onMove` when an element comes to stand somewhere else on the page though nothing scrolled and neither it nor
 * the editor changed its size: a picture above the editor arrived, a banner of the page was closed.
 */
export function followMoves(element: Element, onMove: () => void): () => void {
  let stop: (() => void) | null = null;
  let gone = false;
  loadFloating().then(
    (lib) => {
      if (gone) return;
      const options = { ancestorScroll: false, ancestorResize: false, elementResize: false };
      stop = lib.autoUpdate(element, null, onMove, options);
    },
    () => undefined, // without it the next scroll or change measures again
  );
  return () => {
    gone = true;
    stop?.();
  };
}
