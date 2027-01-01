import { Icon } from "@satrain/react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CellValue, Row } from "../../model.ts";
import { groupRows, type RowGroup } from "../../query.ts";
import { cellOf, cellText } from "../../values.ts";
import { DAY, dayStart, spanOfCell } from "../../view/calendar-math.ts";
import { configString, setConfig, titleFieldOf } from "../../view/model.ts";
import { saveInView } from "../../view/saves.ts";
import { viewerZone, wallSpanOf } from "../../view/time-math.ts";
import {
  type BarEdit,
  barGeometry,
  daysMoved,
  domainOf,
  minutesMoved,
  PX_PER_DAY,
  periodsFor,
  planBarEdit,
  type Scale,
  spanLabel,
  ticksFor,
  xOf,
  ZOOMS,
  type Zoom,
} from "../../view/timeline-math.ts";
import { colorFieldOf, tintOf } from "../../view/tint.ts";
import { windowRange } from "../../view/window.ts";
import { EventPopover } from "../calendar/event-popover.tsx";
import { useDatabaseUI } from "../context.tsx";
import { GroupName } from "../group-name.tsx";
import { useCoarsePointer, useSize, wholeView } from "../hooks.ts";
import { followPress, swallowClick } from "../press-drag.ts";
import { useFound } from "../use-found.ts";
import type { ViewProps } from "../view-props.ts";
import { TimelineAxis } from "./axis.tsx";
import { planHourEdit } from "./hour-edit.ts";
import { TimelineHead } from "./timeline-head.tsx";
import { useLaneCreate } from "./use-lane-create.ts";
import { originShift, showABar, spanValues, useNewBar } from "./use-new-bar.ts";
import { usePinchZoom } from "./use-pinch-zoom.ts";

const AXIS = 40;
/** Row heights for a mouse, for a mouse on a narrow block, and for a finger. */
const LANE = { fine: 36, narrow: 44, coarse: 48 } as const;
/** Width of the sticky titles: on a narrow block they leave most of it to the time axis. */
const TITLES = { wide: 220, narrow: 116 } as const;
/** Days that can be scrolled to before the first and after the last item. */
const ROOM: Readonly<Record<Zoom, number>> = {
  hour: 2,
  day: 14,
  week: 28,
  month: 90,
  quarter: 365,
  year: 365,
};
/** Under this width the block is narrow: shorter titles, and the zoom levels in one menu. */
const NARROW = 560;
/** A bar under this width has no room for its two ends and a middle to move it by. */
const SHORT = 32;

interface Bar {
  readonly row: Row;
  readonly start: number;
  readonly end: number;
  /** The instants on the viewer's wall clock, for timed cells (the hour zoom positions bars with them). */
  readonly wall: { readonly from: number; readonly to: number } | null;
}
type Line =
  | { readonly kind: "group"; readonly key: string | null; readonly count: number }
  | { readonly kind: "bar"; readonly bar: Bar };

/**
 * The timeline: Gantt-style bars from start / end date fields (or one range field), zoom from day to year, group lanes,
 * a today line, drag to move and drag the ends to resize (one undo step), Alt+Arrow keyboard editing and a popover.
 * Vertically windowed (fixed row height); RTL flips the time axis and the drag direction.
 */
export function TimelineView(props: ViewProps): React.JSX.Element {
  const { rows, groups, hasMore } = props;
  const ui = useDatabaseUI();
  const { view, fields, t, ctx, dir, editView, can, history, announce } = ui;
  const dateFields = fields.filter((f) => f.type === "date");
  const startField = fields.find((f) => f.id === configString(view, "startField")) ?? dateFields[0];
  const endField = fields.find((f) => f.id === configString(view, "endField"));
  const zoom: Zoom = ZOOMS.find((z) => z === configString(view, "zoom")) ?? "week";
  const title = titleFieldOf(fields);
  const colorField = colorFieldOf(view, fields);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const box = useSize(scroller);
  const narrow = box.width > 0 && box.width < NARROW;
  // Where titles have little width they take two lines: with air above and below them.
  const ROW = useCoarsePointer() ? LANE.coarse : narrow ? LANE.narrow : LANE.fine;
  const LABEL = narrow ? TITLES.narrow : TITLES.wide;
  // `amount` is whole days, or minutes for a timed bar at the hour zoom.
  const [live, setLive] = useState<{ rowId: string; kind: BarEdit; amount: number } | null>(null);
  const [popover, setPopover] = useState<{
    row: Row;
    anchor: HTMLElement;
    start?: boolean;
  } | null>(null);
  const editable = can("updateRow") && !ui.readOnly;
  const today = dayStart(ctx.now);
  const zone = configString(view, "timeZone") ?? viewerZone();
  const hourBar = (bar: Bar): boolean => zoom === "hour" && bar.wall !== null;

  const { bars, undated } = useMemo(() => {
    const out: Bar[] = [];
    let none = 0;
    for (const row of rows) {
      const s = startField ? spanOfCell(cellOf(row, startField, ctx) as CellValue) : null; // as-ok: formula errors yield no span
      const e =
        endField && endField.id !== startField?.id
          ? spanOfCell(cellOf(row, endField, ctx) as CellValue)
          : null; // as-ok: formula errors yield no span
      if (!s) {
        none++;
        continue;
      }
      const startCell = (row.values[startField?.id ?? ""] ?? null) as CellValue;
      const wall = zoom === "hour" ? wallSpanOf(startCell, zone) : null;
      const endWall =
        wall && endField && endField.id !== startField?.id
          ? wallSpanOf((row.values[endField.id] ?? null) as CellValue, zone)
          : null;
      out.push({
        row,
        start: s.start,
        end: Math.max(s.end, e ? e.end : s.end),
        wall: wall ? { from: wall.from, to: endWall ? endWall.to : wall.to } : null,
      });
    }
    return { bars: out, undated: none };
  }, [rows, startField, endField, ctx, zoom, zone]);

  const lines = useMemo<readonly Line[]>(() => {
    const byRow = new Map(bars.map((b) => [b.row.id, b]));
    const groupSpec = view.group;
    if (!groupSpec) return bars.map((bar) => ({ kind: "bar", bar }));
    const grouped: readonly RowGroup[] =
      groups ?? groupRows(rows, fields, groupSpec, ctx, view.sort);
    return grouped.flatMap((g) => {
      const members = g.rows.flatMap((r) => (byRow.has(r.id) ? [byRow.get(r.id) as Bar] : [])); // as-ok: checked by has
      return members.length === 0 && groupSpec.hideEmpty
        ? []
        : [
            { kind: "group" as const, key: g.key, count: members.length },
            ...members.map((bar) => ({ kind: "bar" as const, bar })),
          ];
    });
  }, [bars, view.group, view.sort, groups, rows, fields, ctx]);

  const domain = useMemo(() => domainOf(bars, today, ROOM[zoom]), [bars, today, zoom]);
  const scale: Scale = useMemo(
    () => ({ origin: domain.from, pxPerDay: PX_PER_DAY[zoom] }),
    [domain.from, zoom],
  );
  const width = xOf(scale, domain.to + DAY);
  const ticks = useMemo(
    () => ticksFor(zoom, domain.from, domain.to, ctx.locale),
    [zoom, domain, ctx.locale],
  );
  const periods = useMemo(
    () => periodsFor(zoom, domain.from, domain.to + DAY, ctx.locale),
    [zoom, domain, ctx.locale],
  );
  const range = windowRange({
    scrollTop,
    viewport: Math.max(ROW, box.height - AXIS),
    rowSize: ROW,
    count: lines.length,
  });
  const groupField = view.group ? fields.find((f) => f.id === view.group?.field) : undefined;
  const sign = dir === "rtl" ? -1 : 1;
  const dragged = useRef(false);

  // Centered on today at the start, and again when the zoom changes.
  const centered = useRef<{ readonly zoom: Zoom; readonly origin: number } | null>(null);
  // Before the browser draws: the bars open at today, they do not jump there.
  useLayoutEffect(() => {
    if (!scroller || box.width === 0) return;
    const before = centered.current;
    if (before?.zoom === zoom && before.origin === scale.origin) return;
    centered.current = { zoom, origin: scale.origin };
    if (before?.zoom === zoom) {
      // An item was put before the first day: what was looked at stays where it is.
      scroller.scrollLeft += sign * originShift(scale, before.origin);
      return;
    }
    scroller.scrollLeft = sign * Math.max(0, xOf(scale, today) - (box.width - LABEL) / 2);
  }, [scroller, box.width, zoom, scale, today, sign, LABEL]);

  const place = {
    scale,
    sign,
    view: { width: Math.max(0, box.width - LABEL), height: Math.max(ROW, box.height - AXIS) },
    rowSize: ROW,
  } as const;
  useFound(props, () => {
    const spans = lines.map((l) => (l.kind === "bar" ? l.bar : null));
    if (scroller) showABar(scroller, place, spans);
  });
  useNewBar({
    ...place,
    scroller,
    today,
    startField,
    endField,
    find: (id) => {
      const index = lines.findIndex((l) => l.kind === "bar" && l.bar.row.id === id);
      const line = lines[index];
      return line?.kind === "bar" ? { index, row: line.bar.row, start: line.bar.start } : null;
    },
    onShow: (row, anchor) => setPopover({ row, anchor, start: true }),
  });

  const apply = (bar: Bar, kind: BarEdit, amount: number): void => {
    if (!startField || amount === 0 || !editable) return;
    const common = {
      kind,
      startField: startField.id,
      endField: endField && endField.id !== startField.id ? endField.id : null,
      start: (bar.row.values[startField.id] ?? null) as CellValue,
      end: endField ? ((bar.row.values[endField.id] ?? null) as CellValue) : null,
    };
    const patch = hourBar(bar)
      ? planHourEdit({ ...common, minutes: amount, zone })
      : planBarEdit({ ...common, days: amount });
    saveInView(
      history.updateRow(bar.row, patch).then(() => {
        announce(t("database.timeline.moved", { range: spanLabel(bar, ctx.locale) }));
        ui.focusItem(bar.row.id);
      }),
    );
  };
  const moved = (bar: Bar, dx: number): number =>
    hourBar(bar) ? minutesMoved(dx, scale, dir) : daysMoved(dx, scale, dir);
  const startDrag = (
    bar: Bar,
    kind: BarEdit,
    short: boolean,
    e: React.PointerEvent<HTMLElement>,
  ): void => {
    const win = e.currentTarget.ownerDocument.defaultView;
    if (!editable || !win || e.button !== 0) return;
    e.stopPropagation();
    const from = e.clientX;
    let amount = 0;
    followPress(win, e, {
      axis: "x",
      // The ends give way at once; a finger on the bar itself, or beside a very short one, may be about to scroll.
      handle: kind !== "move" && !short,
      onMove: (at) => {
        amount = moved(bar, at.x - from);
        setLive({ rowId: bar.row.id, kind, amount });
      },
      onEnd: (end) => {
        setLive(null);
        if (!end.moved) return;
        swallowClick(win, dragged);
        if (end.apply) apply(bar, kind, amount);
      },
    });
  };
  const set = (key: string, value: unknown): void => editView(setConfig(view, key, value));
  usePinchZoom(scroller, zoom, (z) => set("zoom", z), editable);
  const canCreate = ui.cap.createRange && can("createRow") && !ui.readOnly;
  const lane = useLaneCreate({
    enabled: canCreate,
    scale,
    dir,
    onCreate: (from, to) => {
      if (!startField) return;
      ui.startRow(spanValues(startField, endField, from, to));
    },
  });

  if (!startField)
    return <div className="satrain-db-empty">{t("database.timeline.chooseFields")}</div>;
  const preview = (bar: Bar): Bar => {
    if (!live || live.rowId !== bar.row.id) return bar;
    if (hourBar(bar) && bar.wall) {
      const d = live.amount * 60_000;
      const { from, to } = bar.wall;
      const wall =
        live.kind === "move"
          ? { from: from + d, to: to + d }
          : live.kind === "start"
            ? { from: Math.min(from + d, to - 900_000), to }
            : { from, to: Math.max(to + d, from + 900_000) };
      return { ...bar, wall };
    }
    const d = live.amount * DAY;
    return live.kind === "move"
      ? { ...bar, start: bar.start + d, end: bar.end + d }
      : live.kind === "start"
        ? { ...bar, start: Math.min(bar.start + d, bar.end) }
        : { ...bar, end: Math.max(bar.end + d, bar.start) };
  };

  return (
    <div className="satrain-db-timeline">
      <TimelineHead
        zoom={zoom}
        startField={startField}
        endField={endField}
        dateFields={dateFields}
        onSet={set}
        onToday={() => {
          if (scroller)
            scroller.scrollLeft = sign * Math.max(0, xOf(scale, today) - (box.width - LABEL) / 2);
        }}
      />
      <div
        ref={setScroller}
        className="satrain-db-scroll satrain-db-tl-scroll"
        data-whole={wholeView(lines.length * ROW, hasMore)}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        role="region"
        aria-label={t("database.timeline.label")}
        aria-describedby="satrain-db-tl-hint"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard focusable (axe scrollable-region-focusable)
        tabIndex={0}
      >
        <span id="satrain-db-tl-hint" className="satrain-sr-only">
          {t("database.timeline.hint")}
        </span>
        <div
          className="satrain-db-tl"
          style={{
            inlineSize: LABEL + width,
            blockSize: AXIS + (lines.length + (canCreate ? 1 : 0)) * ROW,
          }}
        >
          <TimelineAxis
            scale={scale}
            ticks={ticks}
            periods={periods}
            titles={LABEL}
            height={AXIS}
          />
          <div
            className="satrain-db-tl-today"
            aria-hidden="true"
            style={{
              insetInlineStart: LABEL + xOf(scale, today) + scale.pxPerDay / 2,
              insetBlockStart: AXIS,
            }}
          />
          <ul
            className="satrain-db-tl-rows"
            style={{ blockSize: (lines.length + (canCreate ? 1 : 0)) * ROW }}
          >
            {lines.slice(range.start, range.end).map((line, k) => {
              const i = range.start + k;
              if (line.kind === "group")
                return (
                  <li
                    key={`g:${line.key ?? ""}`}
                    className="satrain-db-tl-group"
                    style={{ insetBlockStart: i * ROW, blockSize: ROW }}
                  >
                    <span
                      className="satrain-db-tl-label satrain-db-tl-label--group"
                      style={{ inlineSize: LABEL }}
                    >
                      <GroupName field={groupField} of={line.key} />{" "}
                      <span className="satrain-db-group__count">{line.count}</span>
                    </span>
                  </li>
                );
              const bar = preview(line.bar);
              const g =
                hourBar(bar) && bar.wall
                  ? {
                      x: xOf(scale, bar.wall.from),
                      width: Math.max(6, ((bar.wall.to - bar.wall.from) / DAY) * scale.pxPerDay),
                    }
                  : barGeometry(scale, bar);
              const label = title ? cellText(title, cellOf(bar.row, title, ctx), ctx) : "";
              return (
                <li
                  key={bar.row.id}
                  className="satrain-db-tl-row"
                  style={{ insetBlockStart: i * ROW, blockSize: ROW }}
                >
                  <span className="satrain-db-tl-label" style={{ inlineSize: LABEL }}>
                    <span
                      className={`satrain-db-tl-title${label ? "" : " satrain-db-muted"}`}
                      dir="auto"
                    >
                      {label || t("database.board.cardTitle")}
                    </span>
                  </span>
                  <div
                    role="button"
                    tabIndex={0}
                    className="satrain-db-tl-bar"
                    data-event={bar.row.id}
                    data-live={live?.rowId === bar.row.id ? "" : undefined}
                    data-tint={tintOf(bar.row, colorField)}
                    data-short={g.width < SHORT ? "" : undefined}
                    style={{ insetInlineStart: LABEL + g.x, inlineSize: g.width }}
                    aria-label={`${label || t("database.board.cardTitle")}, ${spanLabel(bar, ctx.locale)}`}
                    onPointerDown={(e) => startDrag(line.bar, "move", g.width < SHORT, e)}
                    onClick={(e) => {
                      if (!dragged.current) setPopover({ row: bar.row, anchor: e.currentTarget });
                    }}
                    onKeyDown={(e) => {
                      if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
                        e.preventDefault();
                        const step = e.key === "ArrowRight" ? 1 : -1; // later, in every language
                        apply(
                          line.bar,
                          e.shiftKey ? "end" : "move",
                          hourBar(line.bar) ? step * 15 : step,
                        );
                      } else if (e.key === "Enter" || e.key === "F2") {
                        e.preventDefault();
                        setPopover({ row: bar.row, anchor: e.currentTarget });
                      }
                    }}
                  >
                    {editable ? (
                      <>
                        <span
                          className="satrain-db-tl-handle satrain-db-tl-handle--start"
                          aria-hidden="true"
                          onPointerDown={(e) => startDrag(line.bar, "start", g.width < SHORT, e)}
                        />
                        <span
                          className="satrain-db-tl-handle satrain-db-tl-handle--end"
                          aria-hidden="true"
                          onPointerDown={(e) => startDrag(line.bar, "end", g.width < SHORT, e)}
                        />
                      </>
                    ) : null}
                  </div>
                </li>
              );
            })}
            {canCreate ? (
              <li
                className="satrain-db-tl-row satrain-db-tl-new"
                style={{ insetBlockStart: lines.length * ROW, blockSize: ROW }}
              >
                <span
                  className="satrain-db-tl-label satrain-db-muted"
                  style={{ inlineSize: LABEL }}
                >
                  <Icon name="plus" /> {t("database.timeline.newItem")}
                </span>
                {/* biome-ignore lint/a11y/noStaticElementInteractions: pointer-only; the same item is created from the toolbar's New button */}
                <div
                  className="satrain-db-tl-newlane"
                  style={{ insetInlineStart: LABEL }}
                  onPointerDown={lane.start}
                >
                  {lane.range ? (
                    <div
                      className="satrain-db-tl-ghost"
                      aria-hidden="true"
                      style={(() => {
                        const g = barGeometry(scale, {
                          start: Math.min(lane.range.from, lane.range.to),
                          end: Math.max(lane.range.from, lane.range.to),
                        });
                        return { insetInlineStart: g.x, inlineSize: g.width };
                      })()}
                    />
                  ) : null}
                </div>
              </li>
            ) : null}
          </ul>
        </div>
      </div>
      {undated > 0 ? (
        <p className="satrain-db-muted satrain-db-cal-undated">
          {t("database.timeline.undated", { count: undated })}
        </p>
      ) : null}
      {popover ? (
        <EventPopover
          row={rows.find((r) => r.id === popover.row.id) ?? popover.row}
          anchor={popover.anchor}
          start={popover.start === true}
          title={title}
          dateFields={[
            startField,
            ...(endField && endField.id !== startField.id ? [endField] : []),
          ]}
          onClose={() => setPopover(null)}
        />
      ) : null}
    </div>
  );
}
