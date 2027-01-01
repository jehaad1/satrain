import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { CellValue, DateValue, Field } from "../model.ts";
import { dateText } from "../values.ts";
import {
  calendarFor,
  DAY,
  dayStart,
  isoDay,
  monthGrid,
  shiftMonth,
  weekStartFor,
} from "../view/calendar-math.ts";
import { dateCell, fromDateInput, toDateInput } from "../view/input.ts";
import { configString } from "../view/model.ts";
import { readClock, readDay } from "../view/read-date.ts";
import type { CommitMove } from "./cell-editor.tsx";
import { useDatabaseUI } from "./context.tsx";
import { useCoarsePointer } from "./hooks.ts";
import { Panel } from "./panel.tsx";

/** Props of {@link DatePicker}. */
export interface DatePickerProps {
  readonly field: Extract<Field, { type: "date" }>;
  readonly value: CellValue;
  readonly anchor: HTMLElement | null;
  /** What was typed on the cell: the date field starts with it. */
  readonly seed?: string | undefined;
  /** `undefined` = nothing changed. */
  readonly onCommit: (value: CellValue | undefined, move: CommitMove) => void;
  readonly onCancel: () => void;
}

type Edge = "start" | "end";
/** A date while it is edited: `YYYY-MM-DD`, or `YYYY-MM-DDTHH:mm` on the viewer's clock; `""` for none. */
type Draft = Readonly<Record<Edge, string>>;
const dayOf = (s: string): string => s.slice(0, 10);
const clockOf = (s: string): string => s.slice(11);
const msOf = (s: string): number => Date.parse(`${dayOf(s)}T00:00:00Z`);

/**
 * The date editor: a month to pick from and a field to type into (`Mar 11`, `11/3`, tomorrow), with a second one for
 * the end of a range and a time beside each where the field has times. Months are those of the view's calendar. A day of
 * a plain date is the answer and closes it; a range or a time takes what is there when it closes. `Esc` changes nothing.
 */
export function DatePicker(p: DatePickerProps): React.JSX.Element {
  const { t, ctx, dir, view } = useDatabaseUI();
  const { field, value } = p;
  const timed = field.includeTime === true;
  const [draft, setDraft] = useState<Draft>(() => {
    const v: Partial<DateValue> =
      typeof value === "string"
        ? { start: value }
        : value && typeof value === "object" && "start" in value
          ? (value as DateValue) // as-ok: a date cell
          : {};
    return { start: toDateInput(v.start, timed), end: toDateInput(v.end, timed) };
  });
  const [edge, setEdge] = useState<Edge>("start");
  const calendar = calendarFor(configString(view, "calendar"));
  const today = dayStart(ctx.now);
  const [month, setMonth] = useState(() => (draft.start ? msOf(draft.start) : today));
  const [cursor, setCursor] = useState(month);
  const [grid, setGrid] = useState<HTMLDivElement | null>(null);
  const latest = useRef(draft);
  latest.current = draft;
  const done = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  // On a phone the month comes first: a field with the focus would cover it with the keyboard.
  const coarse = useCoarsePointer();

  const finish = (move: CommitMove, from: Draft = latest.current): void => {
    if (done.current) return;
    done.current = true;
    const next = dateCell(
      fromDateInput(from.start, timed),
      field.range ? fromDateInput(from.end, timed) : undefined,
    );
    p.onCommit(JSON.stringify(next) === JSON.stringify(value ?? null) ? undefined : next, move);
  };
  /** A press beside it: what is being typed counts. */
  const leave = (): void => {
    box.current?.querySelector<HTMLInputElement>("input:focus")?.blur();
    finish("stay");
  };
  const cancel = (): void => {
    done.current = true;
    p.onCancel();
  };
  const put = (at: Edge, day: string, clock?: string): Draft => {
    const time = clock ?? (clockOf(latest.current[at]) || (at === "start" ? "09:00" : "10:00"));
    const next = { ...latest.current, [at]: day && timed ? `${day}T${time}` : day };
    latest.current = next;
    setDraft(next);
    if (day) {
      setMonth(msOf(day));
      setCursor(msOf(day));
    }
    return next;
  };
  const pick = (ms: number): void => {
    const day = isoDay(ms);
    if (!field.range) {
      const next = put("start", day);
      if (!timed) finish("stay", next);
      return;
    }
    // A second press before the first one is a new start, not a range that runs backward.
    const at: Edge = edge === "end" && draft.start && day >= dayOf(draft.start) ? "end" : "start";
    if (at === "start" && draft.end && day > dayOf(draft.end)) put("end", "");
    put(at, day);
    setEdge(at === "start" ? "end" : "start");
  };
  const weeks = useMemo(
    () => monthGrid(month, calendar, weekStartFor(ctx.locale)),
    [month, calendar, ctx.locale],
  );
  const fmt = useMemo(() => {
    const lang = `${ctx.locale}-u-ca-${calendar}`;
    const make = (o: Intl.DateTimeFormatOptions): Intl.DateTimeFormat =>
      new Intl.DateTimeFormat(lang, { ...o, timeZone: "UTC" });
    return {
      month: make({ month: "long", year: "numeric" }),
      day: make({ day: "numeric" }),
      weekday: make({ weekday: "narrow" }),
      full: make({ dateStyle: "full" }),
    };
  }, [ctx.locale, calendar]);
  const focusDay = (ms: number): void => {
    // At once, not in the next frame: another month draws other days, and the next key of a held arrow would go nowhere.
    flushSync(() => {
      setCursor(ms);
      if (!weeks.some((w) => w.some((d) => d.ms === ms && d.inMonth))) setMonth(ms);
    });
    grid?.querySelector<HTMLElement>(`[data-day="${isoDay(ms)}"]`)?.focus();
  };
  useEffect(() => {
    if (!grid || !coarse || p.seed !== undefined) return;
    const id = requestAnimationFrame(() =>
      grid.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true }),
    );
    return () => cancelAnimationFrame(id);
  }, [grid, coarse, p.seed]);
  const onGridKey = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    const side = dir === "rtl" ? -1 : 1;
    const by = { ArrowLeft: -side, ArrowRight: side, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (by !== undefined) focusDay(cursor + by * DAY);
    else if (e.key === "PageUp" || e.key === "PageDown")
      focusDay(shiftMonth(cursor, calendar, e.key === "PageUp" ? -1 : 1));
    else return;
    e.preventDefault();
  };
  const [from, to] = [draft.start && msOf(draft.start), draft.end && msOf(draft.end)];
  const inMonthCursor = weeks.some((w) => w.some((d) => d.ms === cursor)) ? cursor : month;
  const edges: readonly Edge[] = field.range ? ["start", "end"] : ["start"];
  return (
    <Panel anchor={p.anchor} dir={dir} label={field.name} onDismiss={leave}>
      <div
        ref={box}
        className="satrain-due-pop satrain-db-date"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            cancel();
          } else if (e.key === "Tab") e.stopPropagation();
        }}
      >
        {edges.map((at) => (
          <div key={at} className="satrain-db-date__row">
            <Typed
              shown={draft[at] ? dateText(dayOf(draft[at]), ctx.locale, false) : ""}
              label={field.range ? t(`database.cell.${at}`) : field.name}
              placeholder={field.range ? t(`database.cell.${at}`) : t("database.date.type")}
              autoFocus={at === "start" && (!coarse || p.seed !== undefined)}
              seed={at === "start" ? p.seed : undefined}
              current={field.range === true && edge === at}
              onFocus={() => setEdge(at)}
              read={(s) => readDay(s, { locale: ctx.locale, now: ctx.now })}
              onRead={(day) => put(at, day)}
              onEnter={() => finish("down")}
            />
            {timed ? (
              <Typed
                shown={draft[at] ? clockText(clockOf(draft[at]), ctx.locale) : ""}
                label={t("database.date.time")}
                placeholder={t("database.date.time")}
                disabled={!draft[at]}
                short
                onFocus={() => setEdge(at)}
                read={readClock}
                onRead={(clock) => put(at, dayOf(latest.current[at]), clock || "00:00")}
                onEnter={() => finish("down")}
              />
            ) : null}
          </div>
        ))}
        <div className="satrain-due-pop__head">
          <button
            type="button"
            className="satrain-due-pop__step"
            data-side="start"
            aria-label={t("database.date.previousMonth")}
            onClick={() => setMonth((m) => shiftMonth(m, calendar, -1))}
          />
          <span className="satrain-due-pop__month" aria-live="polite">
            {fmt.month.format(month)}
          </span>
          <button
            type="button"
            className="satrain-due-pop__step"
            data-side="end"
            aria-label={t("database.date.nextMonth")}
            onClick={() => setMonth((m) => shiftMonth(m, calendar, 1))}
          />
        </div>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: arrow keys move between the day buttons inside */}
        <div ref={setGrid} className="satrain-due-pop__grid" onKeyDown={onGridKey}>
          {(weeks[0] ?? []).map((d) => (
            <span key={`w${d.ms}`} className="satrain-due-pop__weekday" aria-hidden="true">
              {fmt.weekday.format(d.ms)}
            </span>
          ))}
          {weeks.flat().map((d) => (
            <button
              key={d.ms}
              type="button"
              className="satrain-due-pop__day"
              data-day={isoDay(d.ms)}
              data-today={d.ms === today || undefined}
              data-outside={!d.inMonth || undefined}
              data-between={(from && to && d.ms > from && d.ms < to) || undefined}
              aria-pressed={d.ms === from || (field.range === true && d.ms === to)}
              aria-label={fmt.full.format(d.ms)}
              tabIndex={d.ms === inMonthCursor ? 0 : -1}
              onClick={() => pick(d.ms)}
            >
              {fmt.day.format(d.ms)}
            </button>
          ))}
        </div>
        <div className="satrain-db-date__foot">
          <button type="button" className="satrain-btn" onClick={() => pick(today)}>
            {t("database.cell.today")}
          </button>
          {draft.start ? (
            <button
              type="button"
              className="satrain-btn"
              onClick={() => finish("stay", { start: "", end: "" })}
            >
              {t("database.cell.clear")}
            </button>
          ) : null}
        </div>
      </div>
    </Panel>
  );
}

/** "5:30 PM" for "17:30", in the reader's clock and digits. */
function clockText(clock: string, locale: string): string {
  if (!clock) return "";
  return new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: "UTC" }).format(
    Date.parse(`2026-01-01T${clock}:00Z`),
  );
}

/** A small text field that is read when it is left or Enter is pressed; what cannot be read stays, marked. */
function Typed(p: {
  readonly shown: string;
  readonly label: string;
  readonly placeholder: string;
  readonly read: (text: string) => string | null;
  /** What was read (`""` when the field was emptied). */
  readonly onRead: (value: string) => void;
  readonly onEnter: () => void;
  readonly onFocus: () => void;
  readonly seed?: string | undefined;
  readonly autoFocus?: boolean;
  readonly current?: boolean;
  readonly disabled?: boolean;
  readonly short?: boolean;
}): React.JSX.Element {
  const [text, setText] = useState<string | null>(p.seed ?? null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = input.current;
    if (!p.autoFocus || !el) return;
    // The panel is placed first: focusing it before would scroll the page to where it is not.
    const id = requestAnimationFrame(() => {
      el.focus({ preventScroll: true });
      if (p.seed === undefined) el.select();
    });
    return () => cancelAnimationFrame(id);
  }, [p.autoFocus, p.seed]);
  const value = text === null || text.trim() === "" ? null : p.read(text);
  const bad = text !== null && text.trim() !== "" && value === null;
  /** Take what is typed; false when it cannot be read. */
  const take = (): boolean => {
    if (text === null) return true;
    if (bad) return false;
    p.onRead(value ?? "");
    setText(null);
    return true;
  };
  return (
    <span className="satrain-db-date__field" data-short={p.short ? "" : undefined}>
      <input
        ref={input}
        type="text"
        dir="auto"
        className="satrain-due-pop__time-field"
        aria-label={p.label}
        aria-invalid={bad || undefined}
        placeholder={p.placeholder}
        autoComplete="off"
        spellCheck={false}
        disabled={p.disabled}
        data-current={p.current ? "" : undefined}
        value={text ?? p.shown}
        onChange={(e) => setText(e.target.value)}
        onFocus={p.onFocus}
        onBlur={take}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          e.preventDefault();
          if (take()) p.onEnter();
        }}
      />
    </span>
  );
}
