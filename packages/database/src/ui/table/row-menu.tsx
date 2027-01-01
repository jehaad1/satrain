import { Icon, type MenuEntry } from "@satrain/react";
import type { DatabaseUI } from "../context.tsx";

/** What the menu of a table row offers this viewer (empty when nothing is allowed). */
export function rowMenuItems(
  { can, readOnly, t }: DatabaseUI,
  row: { readonly id: string },
): MenuEntry[] {
  const editable = can("updateRow") && !readOnly;
  const items: MenuEntry[] = [
    { id: "open", label: t("database.row.open"), icon: <Icon name="external-link" /> },
    { id: "select", label: t("database.row.select"), icon: <Icon name="check" /> },
    ...(editable
      ? [
          { id: "above", label: t("database.row.insertAbove"), icon: <Icon name="row-above" /> },
          { id: "below", label: t("database.row.insertBelow"), icon: <Icon name="row-below" /> },
          { id: "duplicate", label: t("database.row.duplicate"), icon: <Icon name="copy" /> },
        ]
      : []),
    ...(can("deleteRow")
      ? [
          { kind: "separator", id: "sep" } as const,
          { id: "delete", label: t("database.row.delete"), icon: <Icon name="trash" /> },
        ]
      : []),
  ];
  return row.id === "" ? items.filter((e) => !("id" in e)) : items;
}
