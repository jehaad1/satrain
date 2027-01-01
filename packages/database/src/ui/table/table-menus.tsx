import { Menu } from "@satrain/react";
import type { FieldId, Row } from "../../model.ts";
import { setSummary } from "../../view/model.ts";
import { useDatabaseUI } from "../context.tsx";
import { FieldEditorDialog } from "../field-editor.tsx";
import { SummaryMenu } from "./footer.tsx";
import { rowMenuItems } from "./row-menu.tsx";

/** The row whose menu is open, and where. */
export type RowMenu = { readonly row: Row; readonly anchor: HTMLElement };
/** The column whose summary is being chosen, and where. */
export type SummaryAt = { readonly field: FieldId; readonly anchor: HTMLElement };
/** The column that is being edited or deleted, and where. */
export type FieldDialog = SummaryAtField & { readonly mode: "edit" | "delete" };
type SummaryAtField = { readonly fieldId: FieldId; readonly anchor: HTMLElement };

/** The menus and dialogs that open over the table, one at a time. */
export function TableMenus({
  menu,
  onRowAction,
  onMenuClosed,
  summary,
  onSummaryClosed,
  dialog,
  onDialogClosed,
}: {
  readonly menu: RowMenu | null;
  readonly onRowAction: (id: string, row: Row) => void;
  /** `back`: nothing was chosen, so the focus goes back to the cell. */
  readonly onMenuClosed: (back: boolean) => void;
  readonly summary: SummaryAt | null;
  readonly onSummaryClosed: () => void;
  readonly dialog: FieldDialog | null;
  readonly onDialogClosed: () => void;
}): React.JSX.Element {
  const ui = useDatabaseUI();
  const { t, dir, view, editView, fieldMap } = ui;
  const summed = summary ? fieldMap.get(summary.field) : undefined;
  return (
    <>
      {menu ? (
        <Menu
          open
          anchor={menu.anchor}
          dir={dir}
          label={t("database.row.actions")}
          itemRole="menuitem"
          items={rowMenuItems(ui, menu.row)}
          onSelect={(id) => {
            onMenuClosed(false);
            onRowAction(id, menu.row);
          }}
          onDismiss={(reason) => onMenuClosed(reason !== "outside")}
        />
      ) : null}
      {summary && summed ? (
        <SummaryMenu
          field={summed}
          anchor={summary.anchor}
          fn={view.summary?.[summed.id]}
          onPick={(fn) => editView(setSummary(view, summed.id, fn))}
          onClose={onSummaryClosed}
        />
      ) : null}
      {dialog ? <FieldEditorDialog {...dialog} onClose={onDialogClosed} /> : null}
    </>
  );
}
