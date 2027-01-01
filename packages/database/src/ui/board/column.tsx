import { Icon, IconButton } from "@satrain/react";
import { useState } from "react";
import type { Field } from "../../model.ts";
import type { RowGroup } from "../../query.ts";
import { useDatabaseUI } from "../context.tsx";
import { groupLabel } from "../group-label.ts";
import { GroupName } from "../group-name.tsx";
import type { CardDragging } from "./card-drag.ts";

/** Cards of a column that are drawn at first, and how many more a press adds. */
const STEP = 50;

/** Props of {@link BoardColumn}. */
export interface BoardColumnProps {
  readonly group: RowGroup;
  /** The key in the DOM (the column of cards without a value has one too). */
  readonly id: string;
  readonly field: Field;
  readonly dragging: CardDragging | null;
  readonly collapsed: boolean;
  readonly onCollapse: () => void;
  /** This column is being dragged, or which side of it a dragged one would land on. */
  readonly moving: boolean;
  readonly dropSide: "before" | "after" | undefined;
  /** The handle that moves the column (absent when columns cannot be moved). */
  readonly grip: React.ReactNode;
  readonly onAdd: (() => void) | undefined;
  readonly card: (row: RowGroup["rows"][number]) => React.ReactNode;
}

/** One column of the board: its option, how many cards it has, the cards, and a place to add one. */
export function BoardColumn(p: BoardColumnProps): React.JSX.Element {
  const { t, ctx } = useDatabaseUI();
  const { group, field, dragging } = p;
  const [limit, setLimit] = useState(STEP);
  const label = groupLabel(field, group.key, t, ctx);
  const option =
    field.type === "select" || field.type === "multiSelect"
      ? field.options.find((o) => o.id === group.key)
      : undefined;
  const shown = group.rows.slice(0, limit);
  const more = group.rows.length - shown.length;
  const drop = dragging?.drop?.column === group.key ? dragging.drop.index : null;
  const place = (
    <div
      key="place"
      className="satrain-db-drop satrain-db-drop--card"
      style={{ blockSize: dragging?.height }}
      aria-hidden="true"
    />
  );
  // The place opens among the OTHER cards: the dragged one has left the flow of its column.
  const items: React.ReactNode[] = [];
  let others = 0;
  for (const row of shown) {
    // Wherever its data is by now: the new value can arrive before the drag has ended.
    const lifted = dragging?.rowId === row.id;
    if (!lifted && drop === others) items.push(place);
    if (!lifted) others++;
    items.push(
      <div
        key={row.id}
        role="listitem"
        className="satrain-db-slot"
        data-slide={lifted ? undefined : `${p.id}:${row.id}`}
        data-dragging={lifted ? "" : undefined}
      >
        {p.card(row)}
      </div>,
    );
  }
  if (drop !== null && drop >= others) items.push(place);
  return (
    <section
      className="satrain-db-column"
      data-column={p.id}
      data-tint={option?.color}
      aria-label={t("database.board.column", { name: label, count: group.rows.length })}
      data-collapsed={p.collapsed ? "" : undefined}
      data-column-dragging={p.moving ? "" : undefined}
      data-column-drop={p.dropSide}
    >
      <header className="satrain-db-column__head">
        <button
          type="button"
          className="satrain-db-column__toggle"
          aria-expanded={!p.collapsed}
          aria-label={`${t(p.collapsed ? "database.group.expand" : "database.group.collapse")}: ${label}`}
          onClick={p.onCollapse}
        >
          <GroupName field={field} of={group.key} />
          <span className="satrain-db-group__count">{group.rows.length}</span>
        </button>
        {p.grip}
        {p.onAdd ? (
          <IconButton
            icon="plus"
            label={`${t("database.board.addCard")}: ${label}`}
            onClick={p.onAdd}
          />
        ) : null}
      </header>
      {p.collapsed ? null : (
        <>
          <div className="satrain-db-column__cards" role="list" aria-label={label}>
            {items}
          </div>
          {more > 0 ? (
            <button
              type="button"
              className="satrain-db-column__more"
              onClick={() => setLimit((l) => l + STEP)}
            >
              {t("database.board.more", { count: more })}
            </button>
          ) : null}
          {p.onAdd ? (
            <button
              type="button"
              className="satrain-db-column__more"
              tabIndex={-1}
              onClick={p.onAdd}
            >
              <Icon name="plus" /> {t("database.timeline.newItem")}
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}
