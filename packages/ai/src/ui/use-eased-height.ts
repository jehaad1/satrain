import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

/**
 * A box that goes to its next height softly instead of jumping: `outer` gets the height of `inner` in px, and its
 * `transition` does the rest. What changes while the panel is not there yet, or for people who want less motion, is
 * there at once (the duration tokens see to that).
 */
export function useEasedHeight(): {
  readonly outer: RefObject<HTMLDivElement | null>;
  readonly inner: RefObject<HTMLDivElement | null>;
} {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const [box, content] = [outer.current, inner.current];
    if (!box || !content || typeof ResizeObserver === "undefined") return;
    const fit = (): void => {
      const height = content.offsetHeight; // geometry-ok: the height it goes to is its own content's
      if (height > 0) box.style.blockSize = `${height}px`;
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(content);
    return () => watch.disconnect();
  }, []);
  // The first height is no change.
  useEffect(() => {
    const frame = requestAnimationFrame(() => outer.current?.setAttribute("data-eased", ""));
    return () => cancelAnimationFrame(frame);
  }, []);
  return { outer, inner };
}
