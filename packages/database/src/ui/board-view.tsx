import { Icon, rectOf } from "@satrain/react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Field, Row } from "../model.ts";
import { groupRows, type RowGroup } from "../query.ts";
import { columnValue, neighbourColumn, planBoardMove, reorderWithin } from "../view/board.ts";
import { colorForOption, nextOptionId } from "../view/input.ts";
import { isManualOrder, titleFieldOf, visibleFieldsOf } from "../view/model.ts";
import { isWritable } from "../view/paste.ts";
import { saveInView } from "../view/saves.ts";
import { BoardCard, type CardActs } from "./board/board-card.tsx";
import { type BoardDrop, useCardDrag } from "./board/card-drag.ts";
import { CardMenu, type CardMenuAt } from "./board/card-menu.tsx";
import { BoardColumn } from "./board/column.tsx";
import { useColumnReorder } from "./board/column-drag.ts";
import type { CardKeys } from "./board/keys.ts";
import { coverOf } from "./card.tsx";
import { Choice } from "./choice.tsx";
import { useDatabaseUI } from "./context.tsx";
import { useSlide } from "./drag/use-slide.ts";
import { groupLabel } from "./group-label.ts";
import { duplicateValues } from "./row-structure.ts";
import { useFound } from "./use-found.ts";
import type { ViewProps } from "./view-props.ts";

const groupable = (type: string): boolean => type !== "files";
/** The column of cards that have no value, as a DOM key. */
const NONE = "\u0000";
const keyOf = (k: string | null): string => (k === null ? NONE : k);

/**
 * The board: one column per option of the group field, tinted in the option's color. Cards are dragged with a finger or
 * the mouse (the others make room), moved with Alt and the arrow keys, or sent to a column from their menu. Empty
 * columns stay, so cards can be dropped on them.
 */
export function BoardView(props: ViewProps): React.JSX.Element {
  const { rows, groups } = props;
  const ui = useDatabaseUI();
  const { view, fields, t, ctx, history, can, announce, editView, dir, onOpenRow } = ui;
  const groupField = fields.find((f) => f.id === view.group?.field);
  const [board, setBoard] = useState<HTMLDivElement | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [menu, setMenu] = useState<CardMenuAt | null>(null);
  const { pendingRow: pending, setPendingRow: setPending } = ui;
  const columns = useMemo<readonly RowGroup[]>(
    () =>
      groupField && view.group
        ? (groups ?? groupRows(rows, fields, view.group, ctx, view.sort))
        : [],
    [groupField, view.group, view.sort, groups, rows, fields, ctx],
  );
  const title = titleFieldOf(fields);
  // A result, a time of creation, or the name of the card itself: no card can be put into another of these columns.
  const settable = groupField !== undefined && isWritable(groupField) && groupField !== title;
  const shown = useMemo(
    () =>
      visibleFieldsOf(view, fields).filter((f) => f.id !== title?.id && f.id !== groupField?.id),
    [view, fields, title, groupField],
  );
  const coverField = fields.find((f) => f.id === view.config?.["coverField"]);
  const manual = isManualOrder(view);
  const editable = can("updateRow") && !ui.readOnly;
  const firstId =
    (focused !== null && rows.some((r) => r.id === focused) ? focused : null) ??
    columns.find((c) => c.rows.length > 0)?.rows[0]?.id ??
    null;

  const move = async (row: Row, from: string | null, to: BoardDrop): Promise<void> => {
    const { column, index } = to;
    if (!groupField || (column !== from && !settable)) return;
    const plan = planBoardMove({
      row,
      field: groupField,
      from,
      to: column,
      index,
      columns,
      manual,
      ctx,
    });
    if (plan.noop) return;
    await ui.placeRow(row, plan.patch ?? null, plan.at ?? null, previousOf(columns, from, row.id));
    announce(t("database.board.moved", { column: groupLabel(groupField, column, t, ctx) }));
  };
  const keys = columns.flatMap((c) => (c.key === null ? [] : [c.key]));
  /** Persist a new column order: the view's explicit group order lists the keys (the empty column always stays last). */
  const moveColumn = (key: string, to: number): void => {
    if (!view.group) return;
    const rest = keys.filter((k) => k !== key);
    const at = Math.max(0, Math.min(rest.length, to));
    const next = [...rest.slice(0, at), key, ...rest.slice(at)];
    if (next.join(NONE) === keys.join(NONE)) return;
    editView({ ...view, group: { ...view.group, order: next } });
    ui.focusItem(key);
    announce(
      t("database.board.columnMoved", { name: groupLabel(groupField, key, t, ctx), n: to + 1 }),
    );
  };
  const columnDrag = useColumnReorder({
    board,
    dir,
    enabled: ui.cap.reorderColumns && groupField?.type !== "checkbox",
    onMove: moveColumn,
    overlayHost: ui.overlayHost,
  });
  const drag = useCardDrag({
    board,
    enabled: editable && ui.cap.reorderRows,
    stays: !settable,
    overlayHost: ui.overlayHost,
    onDrop: (id, from, to) => {
      const row = rows.find((r) => r.id === id);
      if (row) saveInView(move(row, from, to).then(() => ui.focusItem(id)));
    },
  });
  useSlide(board, view.id, { placed: false, rtl: dir === "rtl" });

  useFound(props, () => {
    const cards = [...(board?.querySelectorAll<HTMLElement>(".satrain-db-card") ?? [])];
    const [first] = cards;
    if (!board || !first) return;
    const frame = rectOf(board);
    const inside = (el: HTMLElement): boolean => {
      const { left, right } = rectOf(el);
      return left >= frame.left - 1 && right <= frame.right + 1;
    };
    if (cards.some(inside)) return;
    const at = rectOf(first);
    board.scrollLeft += (at.left + at.right - frame.left - frame.right) / 2; // its column in the middle
  });

  const focusCard = (id: string): void => {
    setFocused(id);
    board?.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`)?.focus();
  };
  const refocus = (id: string) => (): void => {
    requestAnimationFrame(() => focusCard(id));
  };
  const remove = (row: Row): void => {
    if (!can("deleteRow") || ui.readOnly) return;
    saveInView(
      history.deleteRows([row]).then(() => announce(t("database.row.deleted", { count: 1 }))),
    );
  };
  const cardKeys: CardKeys = {
    columns,
    rtl: dir === "rtl",
    editable,
    focus: focusCard,
    shift: (row, from, step) => {
      const next = neighbourColumn(columns, from, step);
      if (next === undefined) return;
      const index = columns.find((c) => c.key === next)?.rows.length ?? 0;
      saveInView(move(row, from, { column: next, index }).then(refocus(row.id)));
    },
    nudge: (row, from, step) => {
      const at = reorderWithin(columns.find((c) => c.key === from)?.rows ?? [], row.id, step);
      if (at && manual)
        saveInView(
          history.moveRow(row, at, previousOf(columns, from, row.id)).then(refocus(row.id)),
        );
    },
    open: (row) => onOpenRow(row.id),
    rename: (row) => setEditing(row.id),
    remove,
    menu: (row, from, anchor) => setMenu({ row, from, anchor }),
  };
  const acts = useRef<CardActs>(null as never); // as-ok: filled in the next line, before any card is drawn
  acts.current = {
    keys: cardKeys,
    focus: setFocused,
    edit: setEditing,
    press: drag.start,
    open: (id) => {
      if (!drag.wasDragged()) onOpenRow(id);
    },
  };
  const addColumn = async (field: SelectField): Promise<void> => {
    const name = t("database.board.newColumnName");
    const { options } = field;
    const option = {
      id: nextOptionId(options),
      label: name,
      color: colorForOption(options.length),
    };
    await ui.adapter.updateSchema(ui.databaseId, [
      { op: "updateField", field: { ...field, options: [...options, option] } },
    ]);
    announce(t("database.board.columnAdded", { name }));
  };
  // A card made with the New button starts in the first column, not in a far one for cards without a value.
  const { placeNew } = ui;
  const first = columns.find((c) => c.key !== null)?.key;
  useEffect(() => {
    if (!groupField || !settable || first === undefined) return;
    placeNew.current = () => ({ [groupField.id]: columnValue(groupField, first) });
    return () => {
      placeNew.current = null;
    };
  }, [placeNew, groupField, settable, first]);
  // A just-added card: focus it and start editing its title once it renders.
  useEffect(() => {
    if (pending && rows.some((r) => r.id === pending)) {
      setPending(null);
      setFocused(pending);
      setEditing(pending);
    }
  }, [pending, rows, setPending]);

  if (!groupField || !groupable(groupField.type))
    return (
      <div className="satrain-db-empty">
        <p>{t("database.board.chooseField")}</p>
        {can("editView") ? (
          <Choice
            label={t("database.group.title")}
            value=""
            placeholder={t("database.group.title")}
            options={fields
              .filter((f) => groupable(f.type))
              .map((f) => ({ id: f.id, label: f.name }))}
            onChange={(field) => editView({ ...view, group: { field } })}
          />
        ) : null}
      </div>
    );

  return (
    <div
      ref={setBoard}
      className="satrain-db-board"
      role="group"
      aria-label={ui.schema.name || t("database.untitled")}
      data-dragging={drag.dragging ? "" : undefined}
      data-reordering={columnDrag.reorder ? "" : undefined}
    >
      {columns.map((c) => {
        const k = keyOf(c.key);
        return (
          <BoardColumn
            key={k}
            id={k}
            group={c}
            field={groupField}
            dragging={drag.dragging}
            collapsed={collapsed.has(k)}
            onCollapse={() =>
              setCollapsed((s) => {
                const n = new Set(s);
                if (!n.delete(k)) n.add(k);
                return n;
              })
            }
            moving={columnDrag.reorder?.key === k}
            dropSide={
              columnDrag.reorder && columnDrag.reorder.key !== k
                ? dropSide(columns, columnDrag.reorder, k)
                : undefined
            }
            grip={
              columnDrag.reorder !== null || (ui.cap.reorderColumns && c.key !== null) ? (
                <button
                  type="button"
                  className="satrain-db-column__grip"
                  disabled={c.key === null}
                  data-focus={k}
                  aria-label={`${t("database.board.dragColumn")}: ${groupLabel(groupField, c.key, t, ctx)}`}
                  data-tip={t("database.board.dragColumn")}
                  onPointerDown={(e) => columnDrag.start(k, e)}
                  onKeyDown={(e) => {
                    if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
                    e.preventDefault();
                    const step = (e.key === "ArrowRight") === (dir === "rtl") ? -1 : 1;
                    const at = columns.findIndex((x) => x.key === c.key);
                    if (columns[at + step]) moveColumn(k, at + step);
                  }}
                >
                  <Icon name="grip" />
                </button>
              ) : null
            }
            onAdd={
              can("createRow") && !ui.readOnly && settable
                ? () => ui.startRow({ [groupField.id]: columnValue(groupField, c.key) })
                : undefined
            }
            card={(row) => (
              <BoardCard
                row={row}
                from={c.key}
                title={title}
                fields={shown}
                cover={coverField ? coverOf(row, coverField) : null}
                focused={firstId === row.id}
                editing={editing === row.id}
                acts={acts}
              />
            )}
          />
        );
      })}
      {ui.cap.addColumns && isSelect(groupField) ? (
        <button
          type="button"
          className="satrain-db-column__more satrain-db-addcolumn"
          onClick={() => saveInView(addColumn(groupField))}
        >
          <Icon name="plus" /> {t("database.board.addColumn")}
        </button>
      ) : null}
      {menu ? (
        <CardMenu
          at={menu}
          field={groupField}
          columns={settable ? columns : []}
          onClose={() => setMenu(null)}
          onMove={(to) =>
            saveInView(
              move(menu.row, menu.from, {
                column: to,
                index: columns.find((c) => c.key === to)?.rows.length ?? 0,
              }),
            )
          }
          onAct={(what) => {
            if (what === "open") onOpenRow(menu.row.id);
            else if (what === "delete") remove(menu.row);
            else
              saveInView(
                history
                  .createRow(duplicateValues(fields, menu.row), { after: menu.row.id })
                  .then(() => announce(t("database.row.added"))),
              );
          }}
        />
      ) : null}
    </div>
  );
}

/** The neighbor a row had in its column before a move (for the undo entry). */
function previousOf(
  columns: readonly RowGroup[],
  from: string | null,
  id: string,
): { before?: string; after?: string } {
  const list = columns.find((c) => c.key === from)?.rows ?? [];
  const i = list.findIndex((r) => r.id === id);
  const next = list[i + 1];
  const prev = list[i - 1];
  return next ? { before: next.id } : prev ? { after: prev.id } : {};
}

type SelectField = Extract<Field, { type: "select" | "multiSelect" }>;
const isSelect = (f: Field): f is SelectField => f.type === "select" || f.type === "multiSelect";

/** Which side of column `k` the dragged column would land on (drives the drop line). */
function dropSide(
  columns: readonly RowGroup[],
  drag: { readonly key: string; readonly to: number },
  k: string,
): "before" | "after" | undefined {
  const others = columns.filter((c) => keyOf(c.key) !== drag.key);
  const at = others.findIndex((c) => keyOf(c.key) === k);
  if (at === drag.to) return "before";
  if (at === drag.to - 1 && at === others.length - 1) return "after";
  return undefined;
}
