import type { SatrainEditor } from "@satrain/core";

/** Where the caret is drawn, across the line (viewport px). */
export function caretX(editor: SatrainEditor): number {
  const { view, state } = editor.tiptap;
  return view.coordsAtPos(state.selection.head).left;
}

/** Move the caret along the line it is on to the place nearest to `x`, as an arrow key does between two lines. */
export function caretToX(editor: SatrainEditor, x: number): void {
  const { view, state } = editor.tiptap;
  const at = view.coordsAtPos(state.selection.head);
  editor.selection.atPoint(x, (at.top + at.bottom) / 2);
}
