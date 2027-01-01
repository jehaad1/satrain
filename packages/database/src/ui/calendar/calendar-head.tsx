import { IconButton } from "@satrain/react";
import type { Field } from "../../model.ts";
import type { CalendarSystem } from "../../view/calendar-math.ts";
import { ChoiceField } from "../choice.tsx";
import { ColorChoice } from "../color-choice.tsx";
import { useDatabaseUI } from "../context.tsx";
import { ViewOptions } from "../view-options.tsx";

const MODES = ["month", "week", "day"] as const;

/** Props of {@link CalendarHead}. */
export interface CalendarHeadProps {
  readonly mode: "month" | "week" | "day";
  readonly heading: string;
  readonly dateField: Field;
  readonly dateFields: readonly Field[];
  readonly calendar: CalendarSystem;
  readonly systems: readonly CalendarSystem[];
  readonly onStep: (s: -1 | 1) => void;
  readonly onToday: () => void;
  /** Save a view setting (`mode`, `dateField`, `calendar`, `colorField`). */
  readonly onSet: (key: string, value: unknown) => void;
}

/** The calendar's header: the month, the mode switch, what the view reads (for view editors), and the way back and on. */
export function CalendarHead({
  mode,
  heading,
  dateField,
  dateFields,
  calendar,
  systems,
  onStep,
  onToday,
  onSet,
}: CalendarHeadProps): React.JSX.Element {
  const { t, can } = useDatabaseUI();
  return (
    <div className="satrain-db-cal-head">
      <div className="satrain-db-cal-title" aria-live="polite">
        {heading}
      </div>
      <div className="satrain-db-cal-controls">
        <div role="group" aria-label={t("database.calendar.title")} className="satrain-db-segment">
          {MODES.map((m) => (
            <button
              key={m}
              type="button"
              className="satrain-btn"
              aria-pressed={mode === m}
              onClick={() => onSet("mode", m)}
            >
              {t(`database.calendar.mode.${m}` as "database.calendar.mode.month")}
            </button>
          ))}
        </div>
        {can("editView") ? (
          <ViewOptions>
            <ChoiceField
              label={t("database.calendar.dateField")}
              value={dateField.id}
              options={dateFields.map((f) => ({ id: f.id, label: f.name }))}
              onChange={(id) => onSet("dateField", id)}
            />
            <ColorChoice onSet={onSet} />
            <ChoiceField
              label={t("database.calendar.system")}
              value={calendar}
              options={systems.map((id) => ({
                id,
                label: t(`database.calendar.system.${id}` as "database.calendar.system.gregory"),
              }))}
              onChange={(id) => onSet("calendar", id)}
            />
          </ViewOptions>
        ) : null}
      </div>
      <div className="satrain-db-cal-nav">
        <IconButton
          icon="chevron-left"
          mirror
          label={t("database.calendar.prev")}
          onClick={() => onStep(-1)}
        />
        <button type="button" className="satrain-btn" onClick={onToday}>
          {t("database.calendar.today")}
        </button>
        <IconButton
          icon="chevron-right"
          mirror
          label={t("database.calendar.next")}
          onClick={() => onStep(1)}
        />
      </div>
    </div>
  );
}
