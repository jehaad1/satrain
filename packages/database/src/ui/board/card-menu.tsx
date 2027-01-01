import { Icon, Menu } from "@satrain/react";
import type { Field, Row } from "../../model.ts";
import type { RowGroup } from "../../query.ts";
import { useDatabaseUI } from "../context.tsx";
import { groupLabel } from "../group-label.ts";

/** The card whose menu is open, and where. */
export interface CardMenuAt {
  readonly row: Row;
  readonly from: string | null;
  readonly anchor: HTMLElement;
}

/** What a card offers without dragging it: open, rename, duplicate, delete, and every column it can go to. */
export function CardMenu({
  at,
  field,
  columns,
  onMove,
  onAct,
  onClose,
}: {
  readonly at: CardMenuAt;
  readonly field: Field;
  /** Where it can go; none when its place comes from a result. */
  readonly columns: readonly RowGroup[];
  readonly onMove: (to: string | null) => void;
  readonly onAct: (what: "open" | "duplicate" | "delete") => void;
  readonly onClose: () => void;
}): React.JSX.Element {
  const { t, ctx, dir, can, readOnly } = useDatabaseUI();
  const editable = can("updateRow") && !readOnly;
  return (
    <Menu
      open
      anchor={at.anchor}
      dir={dir}
      label={t("database.row.actions")}
      itemRole="menuitem"
      items={[
        { id: "open", label: t("database.row.open"), icon: <Icon name="external-link" /> },
        ...(can("createRow") && !readOnly
          ? [{ id: "duplicate", label: t("database.row.duplicate"), icon: <Icon name="copy" /> }]
          : []),
        ...(can("deleteRow") && !readOnly
          ? [{ id: "delete", label: t("database.row.delete"), icon: <Icon name="trash" /> }]
          : []),
        ...(editable && columns.length > 0
          ? [
              { kind: "heading", id: "to", label: t("database.board.moveTo") } as const,
              ...columns.map((c, i) => ({
                id: `to:${i}`,
                label: groupLabel(field, c.key, t, ctx),
                checked: c.key === at.from,
              })),
            ]
          : []),
      ]}
      onSelect={(id) => {
        onClose();
        const to = id.startsWith("to:") ? columns[Number(id.slice(3))] : undefined;
        if (to) onMove(to.key);
        else if (id === "open" || id === "duplicate" || id === "delete") onAct(id);
      }}
      onDismiss={onClose}
    />
  );
}
