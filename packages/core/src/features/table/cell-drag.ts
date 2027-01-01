import { firstOf, writeOver } from "../../internal/write-over.ts";
import {
  caretForIme,
  type EditorState,
  Plugin,
  Selection,
  type Transaction,
} from "../../kernel/index.ts";
import { CellSelection, tableEditingKey } from "../../kernel/tables.ts";

const overCells = (state: EditorState, text?: string): Transaction | null =>
  state.selection instanceof CellSelection ? writeOver(state, text) : null;

/**
 * EC-TBL-05: cells chosen with a quick drag stay chosen. While the button is down the tables plugin overrules what the
 * browser selects in the text. Safari reports that selection late, often only after the button is up, and its caret
 * then replaced the cells. So the cells also win after the drag, until the person presses something again.
 */
export function tableCellDragPlugin(): Plugin {
  let held: unknown = null;
  const release = (): boolean => {
    held = null;
    return false;
  };
  return new Plugin({
    appendTransaction(trs, _before, state) {
      const { selection } = state;
      // `-1` is how the tables plugin says that the drag is over.
      if (
        trs.some((tr) => tr.getMeta(tableEditingKey) === -1) &&
        selection instanceof CellSelection
      )
        held = selection;
      return null;
    },
    props: {
      createSelectionBetween: (view) =>
        held === view.state.selection ? view.state.selection : null,
      // Words typed over cells take the place of all that is in them, whichever way the keyboard sends them: some name the
      // first cell only, and the rest kept its words.
      handleTextInput(view, _from, _to, text) {
        const tr = overCells(view.state, text);
        if (tr) view.dispatch(tr.scrollIntoView());
        return tr !== null;
      },
      handleDOMEvents: {
        mousedown: release,
        keydown(view, event) {
          const { selection, doc } = view.state;
          if (selection instanceof CellSelection)
            caretForIme(view, event, Selection.near(doc.resolve(firstOf(selection)), 1).from);
          return release();
        },
        touchstart: release,
        // Firefox takes a press on chosen cells for a drag of their text. That ends the choice of new cells, for the tables
        // plugin listens on the page, before it began. What is there to be dragged (a picture, a link) still is.
        dragstart(view, event) {
          const { target } = event;
          if (!(view.state.selection instanceof CellSelection)) return false;
          if (target instanceof HTMLElement && target.draggable) return false;
          event.preventDefault();
          event.stopPropagation();
          return true;
        },
        // A word that is composed (Chinese, a phone's keyboard) starts in an empty cell of them.
        compositionstart(view) {
          const tr = overCells(view.state);
          if (tr) view.dispatch(tr);
          return release();
        },
      },
    },
  });
}
