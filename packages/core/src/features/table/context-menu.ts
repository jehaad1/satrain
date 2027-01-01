import { Plugin, PluginKey } from "../../kernel/index.ts";
import { CellSelection } from "../../kernel/tables.ts";

/** A right click on one of several selected cells is about all of them: it must not select the one under it. */
export const tableContextMenuPlugin = (): Plugin =>
  new Plugin({
    key: new PluginKey("tableContextMenu"),
    props: {
      handleDOMEvents: {
        mousedown(view, event) {
          const { selection } = view.state;
          if (event.button !== 2 || !(selection instanceof CellSelection)) return false;
          const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
          let inside = false;
          selection.forEachCell((cell, at) => {
            inside ||= pos !== undefined && pos >= at && pos < at + cell.nodeSize;
          });
          if (inside) event.preventDefault();
          return inside;
        },
      },
    },
  });
