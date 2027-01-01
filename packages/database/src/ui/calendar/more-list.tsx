import type { Field, Row } from "../../model.ts";
import { cellOf, cellText } from "../../values.ts";
import { isoDay } from "../../view/calendar-math.ts";
import { useDatabaseUI } from "../context.tsx";
import { Panel } from "../panel.tsx";

/** The "+N more" list of one calendar day. */
export function MoreList({
  day,
  anchor,
  events,
  title,
  tint,
  fmt,
  onPick,
  onClose,
}: {
  day: number;
  anchor: HTMLElement;
  events: readonly { readonly id: string; readonly row: Row }[];
  title: Field | undefined;
  tint: (row: Row) => string | undefined;
  fmt: (iso: string) => string;
  onPick: (row: Row) => void;
  onClose: () => void;
}): React.JSX.Element {
  const { t, dir, ctx } = useDatabaseUI();
  return (
    <Panel
      anchor={anchor}
      dir={dir}
      label={t("database.calendar.moreOn", { date: fmt(isoDay(day)) })}
      onDismiss={onClose}
    >
      <ul className="satrain-db-fieldlist satrain-db-more">
        {events.map((e) => (
          <li key={e.id}>
            <button
              type="button"
              className="satrain-db-more__item"
              data-tint={tint(e.row)}
              onClick={() => onPick(e.row)}
            >
              {title ? cellText(title, cellOf(e.row, title, ctx), ctx) : e.id}
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
