import type { SatrainEditor } from "@satrain/core";

/** Where a block is, in pixels of the layer over the text. */
export interface BlockBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Free page beside it, at the end of the lines. */
  readonly beside: number;
  /** It has lines of words, so nothing may stand on it. */
  readonly words: boolean;
  /** Its own direction: a line of Arabic in an English page ends at the left. */
  readonly dir: string;
}

const WORDS = "p, h1, h2, h3, h4, h5, h6, li, blockquote";

/** The element of a block; a table is as wide as what shows it. */
export function blockElement(editor: SatrainEditor, id: string): HTMLElement | null {
  if (!editor.isMounted) return null;
  const el = editor.tiptap.view.dom.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
  return el?.closest<HTMLElement>(".tableWrapper") ?? el;
}

/** The sign that stands at a block with comments; the block itself while there is none. */
export const signOf = (editor: SatrainEditor, id: string): HTMLElement | null =>
  (editor.isMounted &&
    editor.tiptap.view.dom.parentElement?.querySelector<HTMLElement>(
      `[data-block-comments="${CSS.escape(id)}"] > button`,
    )) ||
  blockElement(editor, id);

/**
 * Tells where some blocks are, at once and whenever that changes: once per frame at most, all reading before anything is
 * written. Blocks that are not on the page (gone, or folded away) are left out.
 *
 * @param layer An element laid over the text, in its box, so everything in it scrolls along.
 * @returns How to stop.
 */
export function followBlocks(
  editor: SatrainEditor,
  layer: HTMLElement,
  ids: readonly string[],
  tell: (boxes: ReadonlyMap<string, BlockBox>) => void,
): () => void {
  const win = layer.ownerDocument.defaultView;
  if (!win || !editor.isMounted) return () => undefined;
  const { tiptap } = editor;
  let frame = 0;
  const measure = (): void => {
    frame = 0;
    if (!editor.isMounted) return;
    const page = layer.getBoundingClientRect();
    const scale = layer.offsetWidth > 0 ? page.width / layer.offsetWidth : 1;
    const boxes = new Map<string, BlockBox>();
    for (const id of ids) {
      const el = blockElement(editor, id);
      const box = el?.getBoundingClientRect();
      if (!el || !box || (box.width === 0 && box.height === 0)) continue;
      boxes.set(id, {
        x: (box.x - page.x) / scale,
        y: (box.y - page.y) / scale,
        width: box.width / scale,
        height: box.height / scale,
        beside: (editor.dir === "rtl" ? box.x - page.x : page.right - box.right) / scale,
        words: el.matches(WORDS),
        dir: win.getComputedStyle(el).direction,
      });
    }
    tell(boxes);
  };
  const later = (): void => {
    if (frame === 0) frame = win.requestAnimationFrame(measure);
  };
  const changed = ({ transaction }: { transaction: typeof tiptap.state.tr }): void => {
    if (transaction.docChanged) later();
  };
  tiptap.on("transaction", changed);
  // Pictures arrive and sections fold: then the text has another height.
  const sizes = "ResizeObserver" in win ? new win.ResizeObserver(later) : null;
  sizes?.observe(tiptap.view.dom);
  sizes?.observe(layer);
  measure();
  return () => {
    tiptap.off("transaction", changed);
    sizes?.disconnect();
    if (frame) win.cancelAnimationFrame(frame);
  };
}
