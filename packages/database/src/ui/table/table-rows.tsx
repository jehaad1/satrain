import type { Field } from "../../model.ts";
import type { CellRange } from "../../view/cell-range.ts";
import { dragPlace } from "../../view/drag-place.ts";
import type { CellPos } from "../../view/grid-nav.ts";
import type { TableItem } from "../../view/model.ts";
import { useDatabaseUI } from "../context.tsx";
import { GroupRow } from "./group-row.tsx";
import type { Column } from "./layout.ts";
import { type RowHandlers, TableRow } from "./row.tsx";

/** Props of {@link TableRows}. */
export interface TableRowsProps {
  /** The rows and group headings to draw, with their place among all of them. */
  readonly shown: readonly { readonly item: TableItem; readonly i: number }[];
  /** Data row number of an item. */
  readonly rowNumber: (i: number) => number;
  readonly height: number;
  readonly columns: readonly Column[];
  readonly active: CellPos;
  /** The selected cells when there are several. */
  readonly range: CellRange | null;
  readonly selected: ReadonlySet<string>;
  readonly editing: (CellPos & { readonly seed: string | undefined }) | null;
  readonly draggable: boolean;
  /** The row that is being dragged, and the gap it is over. */
  readonly drag: { readonly from: number; readonly gap: number } | null;
  readonly titleId: string | undefined;
  readonly on: RowHandlers;
  readonly groupField: Field | undefined;
  readonly onToggleGroup: (key: string) => void;
}

/** The part of the table that is drawn: the rows in view, and group headings between them. */
export function TableRows(p: TableRowsProps): React.JSX.Element {
  const { ctx, t, users, readOnly } = useDatabaseUI();
  return (
    <>
      {p.shown.map(({ item, i }) => {
        const top = dragPlace(i, p.drag) * p.height;
        if (item.kind === "group")
          return (
            <GroupRow
              key={`g:${item.key ?? ""}`}
              item={item}
              index={i}
              top={top}
              height={p.height}
              columns={p.columns}
              field={p.groupField}
              onToggle={p.onToggleGroup}
            />
          );
        const index = p.rowNumber(i);
        const range = p.range && index >= p.range.top && index <= p.range.bottom ? p.range : null;
        const editing = p.editing?.row === index ? p.editing : null;
        return (
          <TableRow
            key={item.group ? `${item.group}:${item.row.id}` : item.row.id}
            row={item.row}
            index={index}
            top={top}
            slide={item.group ? `${item.group}:${item.row.id}` : item.row.id}
            lifted={p.drag?.from === i}
            height={p.height}
            columns={p.columns}
            activeCol={p.active.row === index ? p.active.col : null}
            rangeFrom={range?.left ?? -1}
            rangeTo={range?.right ?? -1}
            selected={p.selected.has(item.row.id)}
            editingCol={editing?.col ?? null}
            seed={editing?.seed}
            draggable={p.draggable}
            titleId={p.titleId}
            on={p.on}
            ctx={ctx}
            t={t}
            users={users}
            readOnly={readOnly}
          />
        );
      })}
    </>
  );
}
