import { Icon, IconButton } from "@satrain/react";
import { memo, useRef, useState } from "react";
import type { CellValue, Row } from "../../model.ts";
import { cellOf, cellText, computedType, isFormulaError, type ValueContext } from "../../values.ts";
import type { CellPos } from "../../view/grid-nav.ts";
import { CellEditor, type CommitMove, opensPanel } from "../cell-editor.tsx";
import { CellView } from "../cell-view.tsx";
import type { DatabaseUI } from "../context.tsx";
import { RatingInput } from "../rating-input.tsx";
import { type Column, gridSizes, templateOf, totalWidth } from "./layout.ts";
import { sameForRow } from "./row-memo.ts";

/** Props of {@link TableRow}. */
export interface TableRowProps {
  readonly row: Row;
  /** Index among the data rows (grid navigation), and the 1-based `aria-rowindex` base. */
  readonly index: number;
  readonly top: number;
  /** Its name among all lines (a row can stand in several groups). */
  readonly slide: string;
  /** A copy of it is being dragged: its place stays open. */
  readonly lifted: boolean;
  readonly height: number;
  readonly columns: readonly Column[];
  /** Column of the grid's current cell when it is in this row. */
  readonly activeCol: number | null;
  /** First and last selected column in this row (-1: none, or only the current cell). */
  readonly rangeFrom: number;
  readonly rangeTo: number;
  readonly selected: boolean;
  /** Column being edited in this row, and the character that started the edit. */
  readonly editingCol: number | null;
  readonly seed: string | undefined;
  readonly draggable: boolean;
  /** The field that names the row: its cell offers to open it. */
  readonly titleId: string | undefined;
  readonly on: RowHandlers;
  readonly ctx: ValueContext;
  readonly t: DatabaseUI["t"];
  readonly users: DatabaseUI["users"];
  readonly readOnly: boolean;
}

/** What a row reports to its table. */
export type RowHandlers = {
  /** A cell was pressed: it becomes the current one, or (with Shift) the far corner of the selected cells. */
  readonly press: (pos: CellPos, e: React.PointerEvent<HTMLElement>) => void;
  readonly startEdit: (pos: CellPos) => void;
  readonly select: (row: Row, shift: boolean) => void;
  readonly commit: (row: Row, col: number, value: CellValue | undefined, move: CommitMove) => void;
  readonly cancel: () => void;
  readonly menu: (row: Row, anchor: HTMLElement) => void;
  readonly dragStart: (row: Row, e: React.PointerEvent<HTMLElement>) => void;
  readonly toggle: (row: Row, col: number) => void;
  readonly open: (row: Row) => void;
};

/**
 * One data row of the grid (absolutely positioned inside the virtual body). It gets everything it shows as props and
 * renders again only when one of them changes: a scroll step costs the rows that came into view, not all of them.
 */
export const TableRow: React.MemoExoticComponent<(p: TableRowProps) => React.JSX.Element> = memo(
  TableRowView,
  (a, b) => {
    const keys = Object.keys(a) as (keyof TableRowProps)[]; // as-ok: the props' own keys
    return keys.every((k) =>
      k === "ctx" ? sameForRow(a.ctx, b.ctx, a.row.id) : Object.is(a[k], b[k]),
    );
  },
);

function TableRowView(p: TableRowProps): React.JSX.Element {
  const { t, ctx, users, on } = p;
  const [cellEl, setCellEl] = useState<HTMLElement | null>(null);
  /** The press of a finger. It may be a scroll, so it waits for the click. */
  const finger = useRef<React.PointerEvent<HTMLElement> | null>(null);
  return (
    <div
      role="row"
      aria-rowindex={p.index + 2}
      aria-selected={p.selected}
      className="satrain-db-row"
      data-row={p.row.id}
      data-slide={p.slide}
      data-lifted={p.lifted ? "" : undefined}
      data-selected={p.selected ? "" : undefined}
      style={{
        insetBlockStart: p.top,
        blockSize: p.height,
        gridTemplateColumns: templateOf(p.columns),
        inlineSize: totalWidth(p.columns),
      }}
    >
      <div
        role="gridcell"
        aria-colindex={1}
        className="satrain-db-td satrain-db-td--lead"
        data-frozen=""
        style={{ insetInlineStart: 0 }}
      >
        {/* One handle: a press opens the row's menu, a drag moves the row. */}
        <IconButton
          icon={p.draggable ? "grip" : "more"} // dots to hold only where the order is by hand
          label={t("database.row.actions")}
          aria-haspopup="menu"
          tabIndex={-1}
          className={`satrain-db-row__more${p.draggable ? " satrain-db-grip" : ""}`}
          onPointerDown={p.draggable ? (e) => on.dragStart(p.row, e) : undefined}
          onClick={(e) => on.menu(p.row, e.currentTarget)}
        />
        <label className="satrain-db-pick">
          <span className="satrain-db-pick__n" aria-hidden="true">
            {p.index + 1}
          </span>
          <input
            type="checkbox"
            aria-label={t("database.row.select")}
            checked={p.selected}
            onChange={() => undefined}
            onClick={(e) => on.select(p.row, e.shiftKey)}
          />
        </label>
      </div>
      {p.columns.map((c, col) => {
        const value = cellOf(p.row, c.field, ctx);
        const isActive = p.activeCol === col;
        const isEditing = p.editingCol === col;
        const computed =
          c.field.type === "formula" ||
          c.field.type === "rollup" ||
          c.field.type === "createdAt" ||
          c.field.type === "updatedAt" ||
          c.field.type === "createdBy" ||
          c.field.type === "updatedBy";
        return (
          // biome-ignore lint/a11y/useKeyWithClickEvents: the grid has the keys (Enter opens the cell)
          <div
            key={c.field.id}
            ref={isEditing ? setCellEl : undefined}
            role="gridcell"
            aria-colindex={col + 2}
            aria-readonly={computed || p.readOnly ? true : undefined}
            tabIndex={isActive ? 0 : -1}
            className="satrain-db-td"
            data-cell={`${p.index}:${col}`}
            data-type={c.field.type}
            {...(c.field.id === p.titleId ? { "data-title": "" } : {})}
            {...(isActive ? { "data-active": "" } : {})}
            {...(isEditing && opensPanel(c.field) ? { "data-open": "" } : {})}
            {...(p.rangeTo >= 0 && col >= p.rangeFrom && col <= p.rangeTo
              ? { "data-in-range": "", "aria-selected": true }
              : {})}
            {...(c.frozen
              ? {
                  "data-frozen": "",
                  ...(col === p.columns.filter((x) => x.frozen).length - 1
                    ? { "data-edge": "" }
                    : {}),
                }
              : {})}
            style={c.frozen ? { insetInlineStart: c.offset } : undefined}
            onContextMenu={(e) => {
              if ((e.target as HTMLElement).closest("a, input, textarea")) return; // as-ok: DOM event target
              e.preventDefault();
              on.menu(p.row, e.currentTarget);
            }}
            {...(c.field.type === "formula" || c.field.type === "rollup"
              ? { "data-result": computedType(c.field) }
              : {})}
            onPointerDown={(e) => {
              finger.current = e.pointerType === "touch" ? e : null;
              if (!finger.current) on.press({ row: p.index, col }, e);
            }}
            onDoubleClick={() => {
              // The box has had both presses already: a third change would leave it other than it was.
              if (c.field.type !== "checkbox") on.startEdit({ row: p.index, col });
            }}
            // A finger has no second click to discover and no keys: one tap is there to write, also on a link. The field
            // it opens has a button that follows it.
            onClickCapture={(e) => {
              const press = finger.current;
              if (!press || isEditing || p.readOnly || !onLink(e.target)) return;
              e.preventDefault();
              e.stopPropagation();
              finger.current = null;
              on.press({ row: p.index, col }, press);
              on.startEdit({ row: p.index, col });
            }}
            onClick={(e) => {
              const press = finger.current; // not read from the click: Safari says "mouse" there
              finger.current = null;
              if (!press || isEditing || onControl(e.target)) return;
              on.press({ row: p.index, col }, press);
              on.startEdit({ row: p.index, col });
            }}
          >
            {isEditing && !opensPanel(c.field) ? null : (
              <div className="satrain-db-cell">
                {c.field.type === "rating" && isActive && !p.readOnly ? (
                  <RatingInput
                    inCell
                    value={typeof value === "number" ? value : 0}
                    max={c.field.max ?? 5}
                    label={c.field.name}
                    onChange={(n) => on.commit(p.row, col, n, "stay")}
                  />
                ) : (
                  <CellView
                    field={c.field}
                    value={value}
                    ctx={ctx}
                    t={t}
                    users={users}
                    onToggle={
                      c.field.type === "checkbox" && !p.readOnly
                        ? () => on.toggle(p.row, col)
                        : undefined
                    }
                  />
                )}
              </div>
            )}
            {isEditing ? (
              <CellEditor
                field={c.field}
                row={p.row}
                value={(p.row.values[c.field.id] ?? null) as CellValue}
                anchor={cellEl}
                seed={p.seed}
                onCommit={(v, move) => on.commit(p.row, col, v, move)}
                onCancel={on.cancel}
              />
            ) : null}
            {c.field.id === p.titleId && !isEditing ? (
              <button
                type="button"
                tabIndex={-1}
                className="satrain-db-open"
                aria-label={`${t("database.row.open")}: ${cellText(c.field, isFormulaError(value) ? null : value, ctx)}`}
                data-tip={t("database.row.open")}
                onPointerDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onClick={() => on.open(p.row)}
              >
                <Icon name="external-link" />
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

const onLink = (target: EventTarget): boolean =>
  target instanceof Element && target.closest(".satrain-db-link") !== null;

/** On a button, a link or a field in the cell: the press is theirs. */
const onControl = (target: EventTarget): boolean =>
  target instanceof Element && target.closest("a, button, input, textarea") !== null;

/** Row height for the view (wrapped cells need more room; fixed so windowing needs no measuring). */
export const rowHeight = (wrap: boolean | undefined, coarse = false): number => {
  const size = gridSizes(coarse);
  return wrap ? size.rowWrap : size.row;
};
