import {
  type ProseNode,
  type Selection,
  TextSelection,
  type Transaction,
} from "../../kernel/index.ts";
import { CellSelection } from "../../kernel/tables.ts";

const { map } = CellSelection.prototype;

/**
 * Somebody has a row or a column selected, and the change of somebody else leaves the table uneven until its repair
 * right behind it. The table engine looks for the cell at the end of that row then, and there is none: it threw, and the
 * change never came in, or it selected the row itself as if it were a cell. The cells that were selected stay selected.
 */
function steady(this: CellSelection, doc: ProseNode, mapping: Transaction["mapping"]): Selection {
  try {
    const moved = map.call(this, doc, mapping);
    if (!(moved instanceof CellSelection) || moved.$anchorCell.depth === moved.$headCell.depth)
      return moved;
  } catch {
    // (No cell there: the two that were selected say it.)
  }
  const at = ({ pos }: { readonly pos: number }) => doc.resolve(mapping.map(pos));
  try {
    return new CellSelection(at(this.$anchorCell), at(this.$headCell));
  } catch {
    return TextSelection.near(at(this.$anchorCell));
  }
}

/** For all tables on the page: the engine makes these selections itself. */
export const steadyCells = (): void => {
  CellSelection.prototype.map = steady;
};
