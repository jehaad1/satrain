import type { SatrainEditor } from "@satrain/core";
import type { Dragged } from "../geometry/drop-target.ts";

/** The selected blocks, or all blocks the selected text runs through when it goes from one into another. */
export function selectedBlocks(editor: SatrainEditor): Dragged | null {
  const { doc, selection } = editor.tiptap.state;
  const { $from, $to, from, to, empty } = selection;
  const blocks = (selection.toJSON() as { type?: string }).type === "satrainBlockRange";
  const oneLine = $from.sameParent($to) && $from.parent.isTextblock;
  const range = !blocks && !empty && !oneLine ? $from.blockRange($to) : null;
  const span = blocks ? { from, to } : range && { from: range.start, to: range.end };
  if (!span) return null;
  const $start = doc.resolve(span.from);
  const ids: string[] = [];
  let whole = true;
  $start.parent.forEach((child, offset) => {
    const at = $start.start() + offset;
    if (at < span.from || at >= span.to) return;
    const own: unknown = child.attrs["id"];
    if (typeof own === "string") ids.push(own);
    else whole = false; // the rows of a table, the title and body of a toggle: not blocks
  });
  return whole && ids.length > 0 ? { ...span, ids } : null;
}

/**
 * The blocks a handle or its menu acts on when it belongs to the block `id`: the selected ones when that block is one of
 * them; else the block alone. With the whole page selected too: a page has no place to be moved to.
 */
export function chosenBlocks(editor: SatrainEditor, id: string): Dragged | null {
  const ref = editor.blocks.get(id as never);
  if (!ref) return null;
  const { selection } = editor.tiptap.state;
  const page = (selection.toJSON() as { type?: string }).type === "all";
  const selected = page ? null : selectedBlocks(editor);
  if (selected && selected.from <= ref.pos && ref.pos < selected.to) return selected;
  const node = editor.tiptap.state.doc.nodeAt(ref.pos);
  return node && { from: ref.pos, to: ref.pos + node.nodeSize, ids: [id] };
}
