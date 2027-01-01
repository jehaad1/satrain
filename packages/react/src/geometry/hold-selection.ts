import type { SatrainEditor } from "@satrain/core";

/** The name of the highlight (`::highlight(satrain-held)` in `interaction.css`). */
const NAME = "satrain-held";

/**
 * Keep the words that are being worked on visible while a field has the focus: a browser draws one selection, and it
 * moves into the field. Painted by the browser over the text (no change to the document or its elements); nothing
 * happens where highlights are not known. Returns what takes it away.
 */
export function holdSelection(
  editor: SatrainEditor,
  ranges: readonly { readonly from: number; readonly to: number }[],
): () => void {
  const { view } = editor.tiptap;
  const doc = view.dom.ownerDocument;
  const win = doc.defaultView;
  const registry = win?.CSS && "highlights" in win.CSS ? win.CSS.highlights : null;
  if (!win || !registry) return () => undefined;
  const held = new win.Highlight(
    ...ranges.map(({ from, to }) => {
      const range = doc.createRange();
      const [start, end] = [view.domAtPos(from), view.domAtPos(to)];
      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);
      return range;
    }),
  );
  registry.set(NAME, held);
  return () => {
    if (registry.get(NAME) === held) registry.delete(NAME);
  };
}
