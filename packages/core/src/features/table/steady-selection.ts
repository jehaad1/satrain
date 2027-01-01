import { Plugin, TextSelection } from "../../kernel/index.ts";

/**
 * A table can have a row that is shorter than the others for a moment: two people changed it, and the page puts it
 * right with the next change. A whole row that is selected then looks for a cell that is not there, and throws in the
 * middle of a change, which would not come in. Here the selection becomes a caret at its place instead. Every change
 * passes here first, also those that plugins add.
 */
export function tableSteadySelectionPlugin(): Plugin {
  return new Plugin({
    filterTransaction(tr, { selection }) {
      try {
        void tr.selection;
      } catch {
        const $head = tr.doc.resolve(tr.mapping.map(selection.head));
        tr.setSelection(TextSelection.near($head));
      }
      return true;
    },
  });
}
