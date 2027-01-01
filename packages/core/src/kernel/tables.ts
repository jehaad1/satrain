// Table engine pieces live in their own kernel module: `prosemirror-tables` declares side effects, so a bundle that
// merely re-exports it would ship it even without the `table` feature.

export type { TableRect } from "@tiptap/pm/tables";
export {
  __clipCells as clipCells,
  __insertCells as insertCells,
  __pastedCells as pastedCells,
  addColumn,
  CellSelection,
  cellAround,
  deleteTable,
  findCell,
  goToNextCell,
  isInTable,
  mergeCells,
  moveTableColumn,
  moveTableRow,
  nextCell,
  removeColumn,
  rowIsHeader,
  selectedRect,
  setCellAttr,
  splitCell,
  TableMap,
  tableEditing,
  tableEditingKey,
  toggleHeader,
  toggleHeaderCell,
} from "@tiptap/pm/tables";
