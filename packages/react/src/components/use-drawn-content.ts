import { drawContent } from "@satrain/core/lean";
import { type RefCallback, useEffect, useRef } from "react";

/** Draws equations and colors code in static content once it is in the page, and again when the content changes. */
export function useDrawnContent(content: unknown): RefCallback<HTMLElement> {
  const at = useRef<HTMLElement | null>(null);
  const ref = useRef<RefCallback<HTMLElement>>((el) => {
    at.current = el;
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: new content is new HTML in the same element
  useEffect(() => {
    if (at.current) drawContent(at.current).catch(() => undefined); // offline: the source stays
  }, [content]);
  return ref.current;
}
