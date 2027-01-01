import type { SatrainEditor } from "@satrain/core";

/** Put the caret at the end of the caption of the picture, video, sound or embed at `pos`; an empty one opens (EC-MED-22). */
export function writeCaption(editor: SatrainEditor, pos: number): void {
  const node = editor.tiptap.state.doc.nodeAt(pos);
  if (!node?.isTextblock) return;
  editor.selection.set(pos + 1 + node.content.size);
  editor.focus();
}
