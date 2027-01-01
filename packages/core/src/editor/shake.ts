import type { EditorView } from "../kernel/index.ts";

/** A short sideways shake of the locked block (Web Animations, so ProseMirror never sees an attribute change). */
export function shake(view: EditorView | null, pos: number): void {
  if (!view || view.isDestroyed) return;
  const el = view.nodeDOM(pos);
  const win = view.dom.ownerDocument.defaultView;
  if (
    !(el instanceof HTMLElement) ||
    win?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
  )
    return;
  el.animate?.(
    [
      { translate: "0" },
      { translate: "-4px" },
      { translate: "4px" },
      { translate: "-2px" },
      { translate: "0" },
    ],
    { duration: 260, easing: "ease-out" },
  );
}
