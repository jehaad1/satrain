/** Parts that take the focus when they open and give it back when they close. */
const SURFACE = "[role=menu],[role=dialog],[role=listbox]";

/**
 * Tells a focus that a person moved with the keyboard from one that was given: by a press, by a menu that closes, by
 * the page. Only the first may show a tooltip.
 */
export function keyMoves(doc: Document): {
  readonly led: (to: Element) => boolean;
  readonly stop: () => void;
} {
  /** The surface the last key was pressed in (`null`: none), `undefined` when no key moves the focus now. */
  let from: Element | null | undefined;
  const key = (e: KeyboardEvent): void => {
    const [at] = e.composedPath();
    from = e.key === "Escape" || !(at instanceof Element) ? undefined : at.closest(SURFACE);
  };
  const press = (): void => {
    from = undefined;
  };
  doc.addEventListener("keydown", key, true);
  doc.addEventListener("pointerdown", press, true);
  return {
    led: (to) => from !== undefined && to.closest(SURFACE) === from,
    stop: () => {
      doc.removeEventListener("keydown", key, true);
      doc.removeEventListener("pointerdown", press, true);
    },
  };
}
