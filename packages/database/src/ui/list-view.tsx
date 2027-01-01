import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Row } from "../model.ts";
import { cellOf, cellText } from "../values.ts";
import { reorderWithin } from "../view/board.ts";
import { dragPlace } from "../view/drag-place.ts";
import { fittingProps, propWidth } from "../view/list-columns.ts";
import { isManualOrder, titleFieldOf, visibleFieldsOf } from "../view/model.ts";
import { planRowMove } from "../view/row-move.ts";
import { saveInView } from "../view/saves.ts";
import { scrollTopFor, windowRange } from "../view/window.ts";
import { useDatabaseUI } from "./context.tsx";
import { useSlide } from "./drag/use-slide.ts";
import { useCoarsePointer, useSize, wholeView } from "./hooks.ts";
import { PropView } from "./prop-view.tsx";
import { useRowStructure } from "./row-structure.ts";
import { AddRowHandle } from "./table/add-handles.tsx";
import { windowWith } from "./table/layout.ts";
import { useReorderDrag } from "./use-reorder-drag.ts";
import type { ViewProps } from "./view-props.ts";

/** Row heights: one line; one line for a finger; and two lines (title over properties) where a row is narrow. */
const LINE = { fine: 36, coarse: 44, narrow: 64 } as const;
/** Under this width the properties move below the title instead of squeezing it. */
const NARROW = 560;

/**
 * The list view: compact rows (title + chosen properties, on a second line where the block is narrow), windowed. One tab stop with Arrow / Home / End
 * navigation; Enter opens the row, F2 edits its title, Delete removes,
 * Alt+Up / Alt+Down reorder when the order is manual.
 */
export function ListView({
  rows,
  total,
  hasMore,
  loadMore,
  loading,
}: ViewProps): React.JSX.Element {
  const ui = useDatabaseUI();
  const { view, fields, t, ctx, history, can, announce, onOpenRow, focusItem } = ui;
  const title = titleFieldOf(fields);
  const props = useMemo(
    () => visibleFieldsOf(view, fields).filter((f) => f.id !== title?.id),
    [view, fields, title],
  );
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const size = useSize(scroller);
  const coarse = useCoarsePointer();
  const narrow = size.width > 0 && size.width < NARROW && props.length > 0;
  const ROW = narrow ? LINE.narrow : coarse ? LINE.coarse : LINE.fine;
  const [active, setActive] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const focusNext = useRef(false);
  const { pendingRow: pending, setPendingRow: setPending } = ui;
  const editable = can("updateRow") && !ui.readOnly;
  const range = windowRange({ scrollTop, viewport: size.height, rowSize: ROW, count: rows.length });
  const manual = isManualOrder(view);
  const [body, setBody] = useState<HTMLDivElement | null>(null);
  const structure = useRowStructure(ui, rows, true);
  const reorder = useReorderDrag({
    body,
    scroller,
    dir: ui.dir,
    enabled: editable && manual && ui.cap.reorderRows,
    gapAt: ({ y }) => Math.max(0, Math.min(rows.length, Math.round(y / ROW))),
    onDrop: (from, gap) => {
      const row = rows[from];
      const plan = planRowMove(rows, from, gap);
      if (!row || !plan.at) return;
      saveInView(
        history.moveRow(row, plan.at, plan.previous).then(() => {
          announce(t("database.row.moved"));
          focusItem(row.id);
        }),
      );
    },
    overlayHost: ui.overlayHost,
  });
  useSlide(body, `${ROW}`, { placed: true, rtl: ui.dir === "rtl" });

  useEffect(() => {
    if (hasMore && !loading && range.end >= rows.length - 20) loadMore();
  }, [hasMore, loading, range.end, rows.length, loadMore]);
  useEffect(() => {
    if (!focusNext.current) return;
    const el = scroller?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      focusNext.current = false;
    }
  });
  useEffect(() => {
    const at = pending ? rows.findIndex((r) => r.id === pending) : -1;
    const row = rows[at];
    if (pending && row && title && editable) {
      setPending(null);
      setActive(at);
      setDraft(cellText(title, cellOf(row, title, ctx), ctx));
      setEditing(row.id);
    }
  }, [pending, rows, title, editable, ctx, setPending]);

  const beginEdit = (row: Row): void => {
    if (!title || !editable) return;
    setDraft(cellText(title, cellOf(row, title, ctx), ctx));
    setEditing(row.id);
  };
  const commit = (row: Row): void => {
    setEditing(null);
    focusNext.current = true;
    if (title && draft !== cellText(title, cellOf(row, title, ctx), ctx))
      saveInView(history.updateRow(row, { [title.id]: draft === "" ? null : draft }));
  };
  const goto = useCallback(
    (i: number): void => {
      const next = Math.max(0, Math.min(rows.length - 1, i));
      focusNext.current = true;
      setActive(next);
      if (scroller)
        scroller.scrollTop = scrollTopFor(next, {
          scrollTop: scroller.scrollTop,
          viewport: size.height,
          rowSize: ROW,
        });
    },
    [rows.length, scroller, size.height, ROW],
  );

  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>, row: Row, i: number): void => {
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    if (e.altKey && manual && editable && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      const step = e.key === "ArrowUp" ? -1 : 1;
      const at = reorderWithin(rows, row.id, step);
      const prev = rows[i + 1]
        ? { before: (rows[i + 1] as Row).id }
        : rows[i - 1]
          ? { after: (rows[i - 1] as Row).id }
          : {}; // as-ok: guarded
      if (at)
        saveInView(
          history.moveRow(row, at, prev).then(() => {
            announce(t("database.row.moved"));
            goto(i + step);
          }),
        );
      return;
    }
    if (e.key === "ArrowDown") goto(i + 1);
    else if (e.key === "ArrowUp") goto(i - 1);
    else if (e.key === "Home") goto(0);
    else if (e.key === "End") goto(rows.length - 1);
    else if (e.key === "PageDown") goto(i + 8);
    else if (e.key === "PageUp") goto(i - 8);
    else if (e.key === "Enter") onOpenRow(row.id);
    else if (e.key === "F2") beginEdit(row);
    else if (e.key === "Delete" && can("deleteRow"))
      saveInView(
        history.deleteRows([row]).then(() => announce(t("database.row.deleted", { count: 1 }))),
      );
    else return;
    e.preventDefault();
  };

  const columns = useMemo(() => fittingProps(props, size.width), [props, size.width]);
  // The dragged row stays in the page however far the list scrolls: a finger's events end with their element.
  const shownRows = windowWith(rows, range, [reorder.drag?.from]);

  return (
    <div
      className="satrain-db-list"
      role="list"
      aria-label={ui.schema.name || t("database.untitled")}
    >
      <div
        ref={setScroller}
        className="satrain-db-scroll"
        data-whole={wholeView(range.total, hasMore)}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      >
        <div ref={setBody} className="satrain-db-body" style={{ blockSize: range.total }}>
          {shownRows.map(({ item: row, i }) => {
            return (
              <div
                key={row.id}
                role="listitem"
                aria-posinset={i + 1}
                aria-setsize={total}
                tabIndex={active === i ? 0 : -1}
                data-index={i}
                data-row={row.id}
                className="satrain-db-list__row"
                data-narrow={narrow ? "" : undefined}
                data-slide={row.id}
                data-lifted={reorder.drag?.from === i ? "" : undefined}
                style={{ insetBlockStart: dragPlace(i, reorder.drag) * ROW, blockSize: ROW }}
                onFocus={() => setActive(i)}
                onKeyDown={(e) => onKeyDown(e, row, i)}
                onPointerDown={(e) => reorder.start(i, e)}
                onClick={() => {
                  if (!reorder.wasDragged()) onOpenRow(row.id);
                }}
              >
                {editing === row.id ? (
                  <input
                    className="satrain-db-cell-input"
                    // biome-ignore lint/a11y/noAutofocus: editing was explicitly started by the user
                    autoFocus
                    dir="auto"
                    value={draft}
                    aria-label={title?.name ?? ""}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={() => commit(row)}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === "Enter") commit(row);
                      else if (e.key === "Escape") {
                        setEditing(null);
                        focusNext.current = true;
                      }
                    }}
                  />
                ) : (
                  <span className="satrain-db-list__title" dir="auto">
                    {title
                      ? cellText(title, cellOf(row, title, ctx), ctx) || (
                          <span className="satrain-db-muted">{t("database.board.cardTitle")}</span>
                        )
                      : ""}
                  </span>
                )}
                <span className="satrain-db-list__props">
                  {narrow
                    ? props.map((f) => (
                        <PropView
                          key={f.id}
                          row={row}
                          field={f}
                          className="satrain-db-list__prop"
                        />
                      ))
                    : columns.map((f) => (
                        <span
                          key={f.id}
                          className="satrain-db-list__cell"
                          style={{ inlineSize: propWidth(f) }}
                        >
                          <PropView row={row} field={f} className="satrain-db-list__prop" />
                        </span>
                      ))}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      {ui.cap.addRows ? (
        <AddRowHandle
          rowHeight={ROW}
          trailingEmpty={structure.trailingEmpty}
          onAdd={structure.addRows}
          onTrim={structure.trimRows}
        />
      ) : null}
    </div>
  );
}
