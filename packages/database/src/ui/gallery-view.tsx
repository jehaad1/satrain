import { useEffect, useMemo, useRef, useState } from "react";
import type { Row } from "../model.ts";
import { dragPlace } from "../view/drag-place.ts";
import { layLines, lineAt } from "../view/lines.ts";
import { configString, isManualOrder, titleFieldOf, visibleFieldsOf } from "../view/model.ts";
import { planRowMove } from "../view/row-move.ts";
import { saveInView } from "../view/saves.ts";
import { Card, coverOf } from "./card.tsx";
import { useDatabaseUI } from "./context.tsx";
import { useSlide } from "./drag/use-slide.ts";
import { useSize, wholeView } from "./hooks.ts";
import { propShows } from "./prop-view.tsx";
import { useRowStructure } from "./row-structure.ts";
import { AddRowHandle } from "./table/add-handles.tsx";
import { useReorderDrag } from "./use-reorder-drag.ts";
import type { ViewProps } from "./view-props.ts";

/** Card sizes (px): the least width (cards share the rest of the line) and the height of a cover. */
const SIZES = {
  s: { w: 172, cover: 96 },
  m: { w: 228, cover: 128 },
  l: { w: 320, cover: 184 },
} as const;
const GAP = 12;
/** Room at the sides for the outline of a card (px). */
const EDGE = 2;
/** What a card is made of (px; the CSS uses the same): its padding, the line of its name, one line per property. */
const CARD = { pad: 24, title: 20, prop: 24 } as const;

/**
 * The gallery: a responsive card grid (cover from a files / URL field), windowed by lines. A line is as tall as
 * its fullest card; heights are counted from what a card shows, never measured. Arrow keys move between
 * cards in two dimensions (reading-direction aware); Enter opens the row, F2 edits its title.
 */
export function GalleryView({ rows, hasMore, loadMore, loading }: ViewProps): React.JSX.Element {
  const ui = useDatabaseUI();
  const { view, fields, t, ctx, dir, can, history, announce, onOpenRow, focusItem } = ui;
  const sizeKey = (["s", "m", "l"] as const).find((k) => k === configString(view, "size")) ?? "m";
  const title = titleFieldOf(fields);
  const coverField = fields.find((f) => f.id === configString(view, "coverField"));
  const fit = configString(view, "fit") === "contain" ? "contain" : "cover";
  const shown = useMemo(
    () => visibleFieldsOf(view, fields).filter((f) => f.id !== title?.id),
    [view, fields, title],
  );
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const box = useSize(scroller);
  const inner = Math.max(0, box.width - 2 * EDGE);
  const cols = Math.max(1, Math.floor((inner + GAP) / (SIZES[sizeKey].w + GAP)));
  const cardW = (inner - (cols - 1) * GAP) / cols;
  const [focused, setFocused] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const focusNext = useRef(false);
  const { pendingRow, setPendingRow } = ui;
  const editable = can("updateRow") && !ui.readOnly;
  const manual = isManualOrder(view);
  const [body, setBody] = useState<HTMLDivElement | null>(null);
  const structure = useRowStructure(ui, rows, true);
  /** The card at each place while one is dragged; the lines are laid out for what stands in them now. */
  const [preview, setPreview] = useState<{ readonly from: number; readonly gap: number } | null>(
    null,
  );
  const heights = useMemo(
    () =>
      rows.map(
        (row) =>
          CARD.pad +
          CARD.title +
          (coverField ? SIZES[sizeKey].cover : 0) +
          CARD.prop * shown.filter((f) => propShows(row, f, ctx)).length,
      ),
    [rows, coverField, sizeKey, shown, ctx],
  );
  const lines = useMemo(() => {
    const placed: number[] = [];
    heights.forEach((h, i) => {
      placed[dragPlace(i, preview)] = h;
    });
    return layLines(placed, cols, GAP);
  }, [heights, cols, preview]);
  const range = {
    start: Math.max(0, lineAt(lines, scrollTop) - 1),
    end: Math.min(lines.tops.length, lineAt(lines, scrollTop + Math.max(1, box.height)) + 2),
  };
  const reorder = useReorderDrag({
    body,
    scroller,
    dir,
    enabled: editable && manual && ui.cap.reorderRows,
    // The dragged card takes the place of the one under the pointer, and the others move up or down by one.
    gapAt: ({ x, y }, from) => {
      const along = (x - EDGE) / (cardW + GAP);
      const col = Math.max(0, Math.min(cols - 1, Math.floor(along)));
      if (along > 0 && along < cols && (along % 1) * (cardW + GAP) > cardW) return null;
      const at = Math.min(rows.length - 1, lineAt(lines, y) * cols + col);
      return at > from ? at + 1 : at;
    },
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
  if (reorder.drag !== preview) setPreview(reorder.drag);
  useSlide(body, `${cardW}`, { placed: true, rtl: dir === "rtl" });

  useEffect(() => {
    if (hasMore && !loading && range.end >= lines.tops.length - 2) loadMore();
  }, [hasMore, loading, range.end, lines.tops.length, loadMore]);
  useEffect(() => {
    if (!focusNext.current) return;
    const el = scroller?.querySelector<HTMLElement>(`[data-index="${focused}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      focusNext.current = false;
    }
  });
  useEffect(() => {
    const at = pendingRow ? rows.findIndex((r) => r.id === pendingRow) : -1;
    if (pendingRow && at >= 0) {
      setPendingRow(null);
      setEditing(pendingRow);
      setFocused(at);
    }
  }, [pendingRow, rows, setPendingRow]);
  const goto = (i: number): void => {
    const next = Math.max(0, Math.min(rows.length - 1, i));
    focusNext.current = true;
    setFocused(next);
    if (scroller) {
      const line = Math.floor(next / cols);
      const top = (lines.tops[line] ?? 0) - GAP;
      const bottom = top + (lines.heights[line] ?? 0) + 2 * GAP;
      if (top < scroller.scrollTop) scroller.scrollTop = top;
      else if (bottom > scroller.scrollTop + box.height) scroller.scrollTop = bottom - box.height;
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>, row: Row, i: number): void => {
    if ((e.target as HTMLElement).tagName === "INPUT") return; // as-ok: DOM event target
    const fwd = dir === "rtl" ? -1 : 1;
    if (e.key === "ArrowRight") goto(i + fwd);
    else if (e.key === "ArrowLeft") goto(i - fwd);
    else if (e.key === "ArrowDown") goto(i + cols);
    else if (e.key === "ArrowUp") goto(i - cols);
    else if (e.key === "Home") goto(0);
    else if (e.key === "End") goto(rows.length - 1);
    else if (e.key === "Enter" || e.key === " ") onOpenRow(row.id);
    else if (e.key === "F2" && editable) setEditing(row.id);
    else if (e.key === "Delete" && can("deleteRow"))
      saveInView(
        history.deleteRows([row]).then(() => announce(t("database.row.deleted", { count: 1 }))),
      );
    else return;
    e.preventDefault();
  };

  return (
    <div
      className="satrain-db-gallery"
      style={{ "--satrain-db-cover": `${SIZES[sizeKey].cover}px` } as React.CSSProperties} // as-ok: custom property
      role="list"
      aria-label={ui.schema.name || t("database.untitled")}
    >
      <div
        ref={setScroller}
        className="satrain-db-scroll"
        data-whole={wholeView(lines.total, hasMore)}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      >
        <div ref={setBody} className="satrain-db-body" style={{ blockSize: lines.total }}>
          {rows.map((row, i) => {
            const at = dragPlace(i, reorder.drag);
            const line = Math.floor(at / cols);
            const lifted = reorder.drag?.from === i;
            if (!lifted && (line < range.start || line >= range.end)) return null;
            return (
              <div
                key={row.id}
                role="listitem"
                className="satrain-db-gallery__place"
                data-slide={row.id}
                data-lifted={lifted ? "" : undefined}
                style={{
                  insetBlockStart: lines.tops[line],
                  insetInlineStart: EDGE + (at % cols) * (cardW + GAP),
                  inlineSize: cardW,
                  blockSize: lines.heights[line],
                }}
              >
                <Card
                  row={row}
                  index={i}
                  title={title}
                  fields={shown}
                  cover={coverOf(row, coverField)}
                  hasCover={coverField !== undefined}
                  fit={fit}
                  focused={focused === i}
                  onPointerDown={(e) => reorder.start(i, e)}
                  editingTitle={editing === row.id}
                  onFocusCard={() => setFocused(i)}
                  onEditTitle={(on) => setEditing(on ? row.id : null)}
                  onOpen={() => {
                    if (!reorder.wasDragged()) onOpenRow(row.id);
                  }}
                  onKeyDown={(e) => onKeyDown(e, row, i)}
                />
              </div>
            );
          })}
        </div>
      </div>
      {ui.cap.addRows ? (
        <AddRowHandle
          rowHeight={CARD.pad + CARD.title + CARD.prop}
          trailingEmpty={structure.trailingEmpty}
          onAdd={structure.addRows}
          onTrim={structure.trimRows}
        />
      ) : null}
    </div>
  );
}
