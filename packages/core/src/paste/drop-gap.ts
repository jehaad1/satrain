import type { SatrainEditor } from "../editor/types.ts";
import { placement } from "../features/behaviors/insert-block.ts";
import { selectionAt } from "../features/behaviors/insert-blocks.ts";
import { dropPoint } from "./drop-point.ts";

/**
 * The gap that files dropped at a point of the window go into: a document position between two blocks (or the start of
 * the empty line they replace). `null`: nothing takes them there. It asks the rule the drop itself follows, so a line
 * drawn there is where the files land.
 * @example
 * ```ts
 * import { fileDropGap, type SatrainEditor } from "@satrain/core";
 *
 * declare const editor: SatrainEditor;
 * declare const event: DragEvent;
 * const gap = fileDropGap(editor, { x: event.clientX, y: event.clientY });
 * ```
 * @since 0.1.0
 */
export function fileDropGap(
  editor: SatrainEditor,
  { x, y }: { readonly x: number; readonly y: number },
): number | null {
  if (!editor.isMounted) return null;
  const { view } = editor.tiptap;
  const at = view.posAtCoords({ left: x, top: y });
  const { nodes } = view.state.schema;
  const type = nodes["image"] ?? nodes["file"];
  if (!at || !type) return null;
  const { pos, before } = dropPoint({ view, at, y });
  const { tr } = view.state; // never dispatched: a list may be opened in it
  tr.setSelection(selectionAt(tr.doc, pos));
  const where = placement(tr, type, before);
  return where && tr.mapping.invert().map(where.pos);
}
