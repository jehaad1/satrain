import { Icon, IconButton, Menu, type MenuEntry } from "@satrain/react";
import { useState } from "react";
import { flushSync } from "react-dom";
import type { FieldId } from "../../model.ts";
import { computedType } from "../../values.ts";
import { COLUMN } from "../../view/model.ts";
import { useDatabaseUI } from "../context.tsx";
import { slideColumns } from "../drag/carry-column.ts";
import { FieldIcon, RenameIcon } from "../field-icon.tsx";
import { useCoarsePointer } from "../hooks.ts";
import { followPress } from "../press-drag.ts";
import { type Column, gridSizes, templateOf, totalWidth } from "./layout.ts";
import { useColumnDrag } from "./use-column-drag.ts";

/** What a header menu item does (handled by the table view). */
export type ColumnAction =
  | "sortAsc"
  | "sortDesc"
  | "sortNone"
  | "hide"
  | "freeze"
  | "unfreeze"
  | "edit"
  | "moveBefore"
  | "moveAfter"
  | "summary"
  | "delete";

/** Props of {@link TableHeader}. */
export interface TableHeaderProps {
  readonly columns: readonly Column[];
  readonly sort: readonly { readonly field: FieldId; readonly dir: "asc" | "desc" }[];
  readonly allSelected: boolean;
  readonly someSelected: boolean;
  readonly onSelectAll: (on: boolean) => void;
  readonly onSort: (field: FieldId) => void;
  readonly onAction: (field: FieldId, action: ColumnAction, anchor: HTMLElement) => void;
  /** Live resize preview (`null` ends it) and the committed width. */
  readonly onResize: (field: FieldId, width: number | null, commit: boolean) => void;
  readonly frozenCount: number;
  /** Move a column to `to` (index among the visible columns); `undefined` = reordering is off. */
  readonly onReorder?: (field: FieldId, to: number) => void;
  /** The "+" cell after the last column (add fields); `undefined` = off. */
  readonly addField?: React.ReactNode;
}

/** Column headers: sort on click, menu, pointer and keyboard resize (logical: mirrored in RTL), frozen columns stick. */
export function TableHeader({
  columns,
  sort,
  allSelected,
  someSelected,
  onSelectAll,
  onSort,
  onAction,
  onResize,
  frozenCount,
  onReorder,
  addField,
}: TableHeaderProps): React.JSX.Element {
  const { t, dir, can } = useDatabaseUI();
  const coarse = useCoarsePointer();
  const [menu, setMenu] = useState<{ field: FieldId; anchor: HTMLElement } | null>(null);
  const editable = can("editView");
  const colDrag = useColumnDrag({
    columns,
    dir,
    enabled: onReorder !== undefined,
    onMove: (field, to) => onReorder?.(field, to),
  });
  const startResize = (c: Column, e: React.PointerEvent<HTMLElement>): void => {
    const win = e.currentTarget.ownerDocument.defaultView;
    if (!win || e.button !== 0) return;
    e.preventDefault();
    const from = e.clientX;
    let width = c.width;
    followPress(win, e, {
      axis: "x",
      handle: true,
      onMove: (at) => {
        width = c.width + (at.x - from) * (dir === "rtl" ? -1 : 1);
        onResize(c.field.id, width, false);
      },
      onEnd: ({ moved, apply }) => {
        if (moved) onResize(c.field.id, apply ? width : null, apply);
      },
    });
  };
  const items = (id: FieldId): MenuEntry[] => {
    const at = columns.findIndex((c) => c.field.id === id);
    const sorted = sort.find((s) => s.field === id);
    return [
      {
        id: "sortAsc",
        label: t("database.sort.asc"),
        icon: <Icon name="sort-asc" />,
        checked: sorted?.dir === "asc",
      },
      {
        id: "sortDesc",
        label: t("database.sort.desc"),
        icon: <Icon name="sort-desc" />,
        checked: sorted?.dir === "desc",
      },
      ...(sorted
        ? [{ id: "sortNone", label: t("database.sort.remove"), icon: <Icon name="x" /> }]
        : []),
      { kind: "separator", id: "s1" },
      ...(onReorder
        ? [
            {
              id: "moveBefore",
              label: t("database.column.moveBefore"),
              icon: <Icon name="arrow-left" mirror />,
              disabled: at === 0,
            },
            {
              id: "moveAfter",
              label: t("database.column.moveAfter"),
              icon: <Icon name="arrow-right" mirror />,
              disabled: at === columns.length - 1,
            },
          ]
        : []),
      ...(editable
        ? [
            {
              id: "hide",
              label: t("database.field.hide"),
              icon: <Icon name="eye" />,
              disabled: columns.length <= 1,
            },
            {
              id: frozenCount === at + 1 ? "unfreeze" : "freeze",
              label:
                frozenCount === at + 1 ? t("database.field.unfreeze") : t("database.field.freeze"),
              icon: <Icon name="header-column" />,
            },
            {
              id: "summary",
              label: t("database.summary.title"),
              icon: <FieldIcon type="formula" />,
            },
          ]
        : []),
      ...(can("editSchema")
        ? [
            { kind: "separator", id: "s2" } as const,
            { id: "edit", label: t("database.field.edit"), icon: <RenameIcon /> },
            { id: "delete", label: t("database.field.delete"), icon: <Icon name="trash" /> },
          ]
        : []),
    ];
  };
  return (
    <div
      role="row"
      aria-rowindex={1}
      className="satrain-db-row satrain-db-row--head"
      style={{
        gridTemplateColumns: templateOf(columns),
        inlineSize: totalWidth(columns),
        blockSize: gridSizes(coarse).header,
      }}
    >
      <div
        role="columnheader"
        aria-colindex={1}
        className="satrain-db-th satrain-db-th--lead"
        data-frozen=""
        style={{ insetInlineStart: 0 }}
      >
        <label className="satrain-db-pick">
          <input
            type="checkbox"
            aria-label={t("database.row.selectAll")}
            checked={allSelected}
            ref={(el) => {
              if (el) el.indeterminate = someSelected && !allSelected;
            }}
            onChange={(e) => onSelectAll(e.target.checked)}
          />
        </label>
      </div>
      {columns.map((c, i) => {
        const s = sort.find((x) => x.field === c.field.id);
        return (
          <div
            key={c.field.id}
            role="columnheader"
            aria-colindex={i + 2}
            aria-sort={s ? (s.dir === "asc" ? "ascending" : "descending") : "none"}
            className="satrain-db-th"
            data-type={c.field.type}
            {...(computedType(c.field) ? { "data-result": computedType(c.field) } : {})}
            {...(c.frozen
              ? { "data-frozen": "", "data-edge": i === frozenCount - 1 ? "" : undefined }
              : {})}
            style={c.frozen ? { insetInlineStart: c.offset } : undefined}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu({ field: c.field.id, anchor: e.currentTarget });
            }}
          >
            <button
              type="button"
              className="satrain-db-th__label"
              data-focus={c.field.id}
              onClick={() => {
                if (!colDrag.wasDragged()) onSort(c.field.id);
              }}
              onPointerDown={onReorder ? (e) => colDrag.start(i, e) : undefined}
              onKeyDown={
                onReorder
                  ? (e) => {
                      if (!e.altKey || !e.shiftKey) return;
                      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                      e.preventDefault();
                      const forward = (e.key === "ArrowRight") === (dir === "ltr");
                      const to = i + (forward ? 1 : -1);
                      const grid = e.currentTarget.closest(".satrain-db-grid");
                      if (to >= 0 && to < columns.length && grid)
                        slideColumns(grid, () => flushSync(() => onReorder(c.field.id, to)));
                    }
                  : undefined
              }
              data-dragging={colDrag.drag?.from === i ? "" : undefined}
              data-reorder={onReorder ? "" : undefined}
              data-tip={c.field.name}
            >
              <FieldIcon type={c.field.type} />
              <span className="satrain-db-th__name" dir="auto">
                {c.field.name}
              </span>
              {s ? (
                <Icon
                  name={s.dir === "asc" ? "arrow-up" : "arrow-down"}
                  className="satrain-db-th__sort"
                  data-dir={s.dir}
                />
              ) : null}
            </button>
            <IconButton
              icon="chevron-down"
              label={t("database.column.menu")}
              aria-haspopup="menu"
              aria-expanded={menu?.field === c.field.id}
              className="satrain-db-th__menu"
              onClick={(e) => setMenu({ field: c.field.id, anchor: e.currentTarget })}
            />
            {editable ? (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label={t("database.column.resize")}
                aria-valuenow={c.width}
                aria-valuemin={COLUMN.min}
                aria-valuemax={COLUMN.max}
                tabIndex={0}
                className="satrain-db-th__resize"
                onPointerDown={(e) => startResize(c, e)}
                onKeyDown={(e) => {
                  if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
                  e.preventDefault();
                  onResize(c.field.id, c.width + (e.key === "ArrowRight" ? 16 : -16), true);
                }}
              />
            ) : null}
          </div>
        );
      })}
      {addField}
      {menu ? (
        <Menu
          open
          anchor={menu.anchor}
          dir={dir}
          label={t("database.column.menu")}
          itemRole="menuitem"
          items={items(menu.field)}
          onSelect={(id) => {
            const { field, anchor } = menu;
            setMenu(null);
            onAction(field, id as ColumnAction, anchor);
          }}
          onDismiss={() => setMenu(null)}
        />
      ) : null}
    </div>
  );
}
