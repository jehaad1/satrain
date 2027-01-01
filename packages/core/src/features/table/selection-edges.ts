import { Decoration, DecorationSet, Plugin } from "../../kernel/index.ts";
import { CellSelection, selectedRect } from "../../kernel/tables.ts";

/**
 * Marks which sides of the selected cells are the outside of the selection (`data-edge="top start"`), so the styles can
 * draw one frame around the whole range instead of a box per cell. Sides are logical: `start` is the first column.
 */
export function tableSelectionEdgesPlugin(): Plugin {
  return new Plugin({
    props: {
      decorations(state) {
        const { selection } = state;
        if (!(selection instanceof CellSelection)) return null;
        const rect = selectedRect(state);
        const { map, tableStart } = rect;
        const out: Decoration[] = [];
        selection.forEachCell((cell, pos) => {
          const at = map.findCell(pos - tableStart);
          const sides = [
            at.top <= rect.top && "top",
            at.bottom >= rect.bottom && "bottom",
            at.left <= rect.left && "start",
            at.right >= rect.right && "end",
          ].filter(Boolean);
          if (sides.length > 0)
            out.push(Decoration.node(pos, pos + cell.nodeSize, { "data-edge": sides.join(" ") }));
        });
        return DecorationSet.create(state.doc, out);
      },
    },
  });
}
