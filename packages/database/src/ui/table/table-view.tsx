import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Row } from "../../model.ts";
import { clearPatches, fillDownPatches } from "../../view/cell-range.ts";
import type { CellPos } from "../../view/grid-nav.ts";
import { flattenGroups, isManualOrder, titleFieldOf, visibleFieldsOf } from "../../view/model.ts";
import { saveInView } from "../../view/saves.ts";
import { scrollTopFor, windowRange } from "../../view/window.ts";
import { useDatabaseUI } from "../context.tsx";
import { useSlide } from "../drag/use-slide.ts";
import { useCoarsePointer, useSideEdges, useSize, wholeView } from "../hooks.ts";
import type { ViewProps } from "../view-props.ts";
import { useRowActions } from "./actions.ts";
import { AddFieldHandle, AddRowHandle } from "./add-handles.tsx";
import { BulkBar } from "./bulk-bar.tsx";
import { TableFooter } from "./footer.tsx";
import { TableHeader } from "./header.tsx";
import {
  ADD_COLUMN,
  columnsOf,
  gridSizes,
  leadFor,
  revealColumn,
  totalWidth,
  windowWith,
} from "./layout.ts";
import { type RowHandlers, rowHeight } from "./row.tsx";
import { useDataRows, useStableHandlers } from "./row-memo.ts";
import { type FieldDialog, type RowMenu, type SummaryAt, TableMenus } from "./table-menus.tsx";
import { TableRows } from "./table-rows.tsx";
import { useArrivals } from "./use-arrivals.ts";
import { useCellRange } from "./use-cell-range.ts";
import { useCellWriting } from "./use-cell-writing.ts";
import { useClipboard } from "./use-clipboard.ts";
import { useColumnActions } from "./use-column-actions.ts";
import { useCurrentCell } from "./use-current-cell.ts";
import { type GridKeys, onGridKey } from "./use-grid-keys.ts";
import { usePickedRows } from "./use-picked-rows.ts";
import { useRowDrag } from "./use-row-drag.ts";
import { useTableStructure } from "./use-structure.ts";

/** The cell an element is, by its `data-cell`. */
function cellAt(el: Element): CellPos | null {
  const [row, col] = (el.getAttribute("data-cell") ?? "").split(":").map(Number);
  return row !== undefined && col !== undefined ? { row, col } : null;
}

/**
 * The table view: an accessible, windowed data grid. Only visible rows exist in the DOM, so 100k rows
 * scroll without cost. Keyboard: arrows / Home / End / PageUp / PageDown move (reading direction aware), Enter or F2
 * edits, typing starts editing, Delete clears, Space toggles checkboxes, Tab moves on, Ctrl+C / V copy and paste
 * spreadsheet text, Ctrl+Z / Y undo and redo.
 */
export function TableView({
  rows,
  groups,
  total,
  hasMore,
  loadMore,
  loading,
}: ViewProps): React.JSX.Element {
  const ui = useDatabaseUI();
  const { view, fields, t, dir, history, can, announce, onOpenRow } = ui;
  const vfields = useMemo(() => visibleFieldsOf(view, fields), [view, fields]);
  const [live, setLive] = useState<Readonly<Record<string, number>>>({});
  const coarse = useCoarsePointer();
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const size = useSize(scroller);
  const sizes = gridSizes(coarse);
  const lead = leadFor(sizes, total);
  const columns = useMemo(
    () => columnsOf(view, vfields, live, lead, size.width, ui.ctx.locale),
    [view, vfields, live, lead, size.width, ui.ctx.locale],
  );
  const height = rowHeight(view.wrapCells, coarse);
  const frozenWidth = columns.reduce((w, c) => (c.frozen ? w + c.width : w), lead);
  const summed = rows.length > 0 && Object.keys(view.summary ?? {}).length > 0;
  const chrome = sizes.header + (summed ? sizes.footer : 0);
  const grouped = view.group !== undefined && groups !== null;
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const items = useMemo(
    () =>
      grouped && groups
        ? flattenGroups(groups, collapsed)
        : rows.map((row) => ({ kind: "row" as const, row, group: null })),
    [grouped, groups, collapsed, rows],
  );
  const { dataRows, itemIndex, rowIndex } = useDataRows(items);
  const picks = usePickedRows(dataRows);
  const { selected } = picks;
  const [menu, setMenu] = useState<RowMenu | null>(null);
  const [fieldDialog, setFieldDialog] = useState<FieldDialog | null>(null);
  const [summaryMenu, setSummaryMenu] = useState<SummaryAt | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const wide = totalWidth(columns) + (ui.cap.addFields ? ADD_COLUMN : 0);
  const edges = useSideEdges(scroller, wide - size.width);
  const bodyRef = useRef<HTMLDivElement>(null);
  const actions = useRowActions(ui, vfields, dataRows);
  const editable = can("updateRow") && !ui.readOnly;
  const dims = {
    rows: dataRows.length,
    cols: columns.length,
    dir,
    page: Math.max(1, Math.floor((size.height - chrome) / height) - 1),
  };
  const bodyViewport = Math.max(height, size.height - chrome);
  const cell = useCurrentCell({
    rows: dataRows,
    cols: columns.length,
    body: () => bodyRef.current,
    onCarried: (from, to) => {
      // In sight before, in sight after; somebody who scrolled away from it stays where they are.
      const top = (itemIndex[from] ?? 0) * height - (scroller?.scrollTop ?? 0);
      if (top > -height && top < bodyViewport) reveal(to);
    },
  });
  const { active, editing } = cell;
  const range = windowRange({
    scrollTop,
    viewport: bodyViewport,
    rowSize: height,
    count: items.length,
  });
  const sort = view.sort ?? [];
  const manual = isManualOrder(view);
  const cells = useCellRange({
    active,
    body: bodyRef.current,
    scroller,
    columns,
    height,
    rtl: dir === "rtl",
    rows: dataRows,
    rowAt: (item) => {
      const last = Math.max(0, Math.min(items.length - 1, item));
      for (let i = last; i >= 0; i--) {
        const n = rowIndex.get(i);
        if (n !== undefined) return n;
      }
      return 0;
    },
  });
  const structure = useTableStructure(ui, vfields, dataRows, !grouped);
  const rowDrag = useRowDrag({
    body: bodyRef.current,
    scroller,
    rows: dataRows,
    height,
    enabled: editable && ui.cap.reorderRows,
    overlayHost: ui.overlayHost,
    onMove: (row, at, previous) => {
      follow(row.id);
      saveInView(
        history.moveRow(row, at, previous).then(
          () => announce(t("database.row.moved")),
          (error: unknown) => {
            follow(null);
            throw error;
          },
        ),
      );
    },
  });
  useSlide(bodyRef.current, `${height}`, { placed: true, rtl: dir === "rtl" });

  useEffect(() => {
    if (hasMore && !loading && range.end >= items.length - 20) loadMore();
  }, [hasMore, loading, range.end, items.length, loadMore]);

  const reveal = useCallback(
    (pos: CellPos): void => {
      const item = itemIndex[pos.row];
      if (item === undefined || !scroller) return;
      scroller.scrollTop = scrollTopFor(item, {
        scrollTop: scroller.scrollTop,
        viewport: bodyViewport,
        rowSize: height,
      });
      revealColumn(scroller, columns[pos.col], frozenWidth, size.width, dir === "rtl");
    },
    [itemIndex, scroller, bodyViewport, height, columns, frozenWidth, size.width, dir],
  );
  const follow = useArrivals({
    rows: dataRows,
    onNew: (at) => {
      cell.pick(at, true);
      cell.edit(at, undefined);
      reveal(at);
    },
    onMoved: (row) => go({ row, col: active.col }),
  });
  const go = (pos: CellPos): void => {
    cell.pick(pos, true);
    cells.extend(null);
    reveal(pos);
  };
  const writing = useCellWriting({
    ui,
    fields: vfields,
    rows: dataRows,
    dims,
    editable,
    coarse,
    cell,
    go,
  });
  const open = (row: Row): void => onOpenRow(row.id);
  const removePicked = (): void => {
    saveInView(actions.remove(picks.rows));
    picks.none();
  };
  const keys: GridKeys = {
    editing: editing !== null,
    active,
    head: cells.head,
    many: cells.many,
    dims,
    row: dataRows[active.row],
    field: vfields[active.col],
    picked: selected.size,
    writable: writing.writable,
    go,
    extend: (to) => {
      cells.extend(to);
      if (to) reveal(to);
    },
    pickAll: picks.all,
    pickNone: picks.none,
    pick: (row) => picks.pick(row, false),
    edit: (seed) => writing.start(active, seed),
    toggle: (row) => writing.toggle(row, active.col),
    rate: (row, n) => writing.rate(row, active.col, n),
    clear: () => {
      if (editable) saveInView(actions.write(clearPatches(dataRows, vfields, cells.range)));
    },
    removePicked: () => {
      if (can("deleteRow") && !ui.readOnly) removePicked();
    },
    fillDown: () => {
      if (editable) saveInView(actions.write(fillDownPatches(dataRows, vfields, cells.range)));
    },
    open,
    menu: (row) => {
      const el = bodyRef.current?.querySelector<HTMLElement>(
        `[data-cell="${active.row}:${active.col}"]`,
      );
      if (el) setMenu({ row, anchor: el });
    },
  };
  const clipboard = useClipboard(scroller, {
    actions,
    editable,
    picked: picks.rows,
    range: cells.range,
    rows: dataRows,
    fields: vfields,
    clear: keys.clear,
    onPasted: (r) => {
      cell.pick({ row: r.top, col: r.left }, false);
      cells.extend({ row: r.bottom, col: r.right });
    },
    attach: ui.attach.enabled ? ui.attach.add : null,
  });

  const rowHandlers = useStableHandlers<RowHandlers>({
    press: (pos, e) => {
      if (e.shiftKey) {
        e.preventDefault(); // no text selection, and the current cell keeps the focus
        cells.extend(pos);
        return;
      }
      cells.extend(null);
      cell.pick(pos, false);
      picks.from(pos.row);
      cells.start(e);
    },
    startEdit: writing.start,
    select: picks.pick,
    commit: writing.commit,
    cancel: () => {
      cell.stop();
      cell.focus();
    },
    menu: (r, anchor) => {
      if (!rowDrag.wasDragged()) setMenu({ row: r, anchor });
    },
    dragStart: rowDrag.start,
    toggle: writing.toggle,
    open: (r) => onOpenRow(r.id),
  });

  const { onSort, onAction, onResize } = useColumnActions(ui, vfields, structure.reorderField, {
    setLive,
    openFieldDialog: setFieldDialog,
    openSummary: setSummaryMenu,
  });

  /** The menu of a picked row acts on every picked one. */
  const picked = (row: Row): readonly Row[] => (selected.has(row.id) ? picks.rows : [row]);
  const runRowAction = async (id: string, row: Row): Promise<void> => {
    if (id === "open") onOpenRow(row.id);
    else if (id === "select") picks.pick(row, false);
    else if (id === "above" || id === "below")
      ui.startRow(undefined, id === "above" ? { before: row.id } : { after: row.id });
    else if (id === "duplicate") await actions.duplicate(picked(row));
    else if (id === "delete") await actions.remove(picked(row));
    if (id === "delete") picks.none();
  };

  // The current cell keeps the focus, and the keys keep working, however far the table is scrolled away from it. The row
  // that is being dragged stays as well: a finger's events end with the element it went down on.
  const rowsShown = windowWith(items, range, [itemIndex[active.row], rowDrag.drag?.from]);
  const titleId = titleFieldOf(fields)?.id;
  const groupField = view.group ? fields.find((f) => f.id === view.group?.field) : undefined;

  return (
    <div
      className="satrain-db-table"
      data-scroll-loaded={dataRows.length}
      data-more-start={edges.start ? "" : undefined}
      data-more-end={edges.end ? "" : undefined}
      style={
        {
          "--satrain-db-start": `${lead + 8}px`,
          "--satrain-db-frozen": `${frozenWidth}px`,
        } as React.CSSProperties
      } // as-ok: custom properties
    >
      <div
        ref={setScroller}
        className="satrain-db-scroll"
        data-whole={wholeView(range.total, hasMore)}
        onScroll={(e) => {
          setScrollTop(e.currentTarget.scrollTop);
          edges.update(e.currentTarget.scrollLeft);
        }}
        onKeyDown={(e) => onGridKey(e, keys)}
        {...clipboard}
      >
        <div
          role="grid"
          aria-label={ui.schema.name || t("database.untitled")}
          aria-rowcount={total + (summed ? 2 : 1)}
          aria-colcount={columns.length + 1}
          aria-describedby="satrain-db-grid-hint"
          style={{ inlineSize: wide }}
          className="satrain-db-grid"
          data-picking={selected.size > 0 ? "" : undefined}
        >
          <span id="satrain-db-grid-hint" className="satrain-sr-only">
            {t("database.grid.hint")}
          </span>
          <TableHeader
            columns={columns}
            sort={sort}
            allSelected={dataRows.length > 0 && selected.size === dataRows.length}
            someSelected={selected.size > 0}
            onSelectAll={(on) => (on ? picks.all() : picks.none())}
            onSort={onSort}
            onAction={onAction}
            onResize={onResize}
            frozenCount={view.frozenFields ?? 0}
            {...(ui.cap.reorderFields ? { onReorder: structure.reorderField } : {})}
            {...(ui.cap.addFields
              ? { addField: <AddFieldHandle fieldCount={fields.length} at={totalWidth(columns)} /> }
              : {})}
          />
          <div
            ref={bodyRef}
            role="rowgroup"
            className="satrain-db-body"
            style={{ blockSize: range.total }}
            onFocus={(e) => {
              const at = cellAt(e.target);
              if (at) cell.arrived(at);
            }}
          >
            <TableRows
              shown={rowsShown}
              rowNumber={(i) => (grouped ? (rowIndex.get(i) ?? 0) : i)}
              height={height}
              columns={columns}
              active={active}
              range={cells.many ? cells.range : null}
              selected={selected}
              editing={editing}
              draggable={editable && ui.cap.reorderRows && manual && !grouped}
              drag={rowDrag.drag}
              titleId={titleId}
              on={rowHandlers}
              groupField={groupField}
              onToggleGroup={(key) =>
                setCollapsed((c) => {
                  const n = new Set(c);
                  if (n.has(key)) n.delete(key);
                  else n.add(key);
                  return n;
                })
              }
            />
          </div>
          {ui.cap.addRows ? (
            <div role="row">
              <div role="gridcell" aria-colspan={columns.length + 1}>
                <AddRowHandle
                  rowHeight={height}
                  trailingEmpty={structure.trailingEmpty}
                  onAdd={structure.addRows}
                  onTrim={structure.trimRows}
                />
              </div>
            </div>
          ) : null}
          {summed ? (
            <TableFooter
              columns={columns}
              rows={dataRows}
              summary={view.summary ?? {}}
              partial={hasMore}
              rowIndex={total + 2}
              onOpen={setSummaryMenu}
            />
          ) : null}
        </div>
        {loading ? (
          <div className="satrain-db-loading" role="status">
            {t("database.loadMore")}
          </div>
        ) : null}
        {actions.pasting ? (
          <div className="satrain-db-loading" role="status">
            {t("database.importProgress", actions.pasting)}{" "}
            <button type="button" className="satrain-btn" onClick={actions.cancelPaste}>
              {t("database.cancel")}
            </button>
          </div>
        ) : null}
      </div>
      {selected.size > 0 ? (
        <BulkBar
          rows={picks.rows}
          fields={vfields}
          write={actions.write}
          onDuplicate={() => saveInView(actions.duplicate(picks.rows))}
          onRemove={keys.removePicked}
          onDone={keys.pickNone}
        />
      ) : null}
      <TableMenus
        menu={menu}
        onRowAction={(id, row) => saveInView(runRowAction(id, row))}
        onMenuClosed={(back) => {
          setMenu(null);
          if (back) cell.focus();
        }}
        summary={summaryMenu}
        onSummaryClosed={() => setSummaryMenu(null)}
        dialog={fieldDialog}
        onDialogClosed={() => setFieldDialog(null)}
      />
    </div>
  );
}
