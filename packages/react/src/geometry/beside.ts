import { type RefObject, useLayoutEffect, useState } from "react";

/** Below this the words would be left with less than a comfortable line beside a panel. */
const LEAST = 960;

/**
 * Where a panel stands that is a direct child of the editor: `beside` the words when the editor is wide enough,
 * `away` when it is not (there is a button for it then), `own` when the page has put it somewhere itself. Only one panel
 * can stand beside the words: a second one is left where the page wrote it.
 */
export type PanelPlace = "own" | "beside" | "away";

/** {@link PanelPlace} of the panel at `ref`, before the first paint and again whenever the editor changes its width. */
export function usePanelPlace(ref: RefObject<HTMLElement | null>): PanelPlace {
  const [place, setPlace] = useState<PanelPlace>("own");
  useLayoutEffect(() => {
    const el = ref.current;
    const editor = el?.parentElement;
    if (!el || !editor?.matches(".satrain-editor") || typeof ResizeObserver === "undefined") return;
    const look = (): void => {
      const width = editor.offsetWidth; // geometry-ok: the room the whole editor has
      if (width === 0) return; // not shown now
      // It begins where the text does, under whatever the page and the toolbar put above it.
      const body = editor.querySelector<HTMLElement>(":scope > .satrain-editor-body");
      el.style.setProperty("--_from", `${body?.offsetTop ?? 0}px`); // geometry-ok: the start of the text
      const taken = [...editor.children].some((c) => c !== el && c.hasAttribute("data-beside"));
      const next = width < LEAST ? "away" : taken ? "own" : "beside";
      // At once, and not with the next render: a second panel of the same moment must see it.
      el.toggleAttribute("data-beside", next === "beside");
      setPlace(next);
    };
    look();
    const size = new ResizeObserver(look);
    size.observe(editor);
    return () => size.disconnect();
  }, [ref]);
  return place;
}
