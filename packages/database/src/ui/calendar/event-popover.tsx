import { IconButton } from "@satrain/react";
import { useLayoutEffect, useRef, useState } from "react";
import type { CellValue, Field, Row } from "../../model.ts";
import { cellOf, cellText } from "../../values.ts";
import { saveInView } from "../../view/saves.ts";
import { colorFieldOf } from "../../view/tint.ts";
import { useDatabaseUI } from "../context.tsx";
import { Panel } from "../panel.tsx";
import { LongText } from "../row-page/long-text.tsx";
import { Property } from "../row-page/property.tsx";

/** Props of {@link EventPopover}. */
export interface EventPopoverProps {
  readonly row: Row;
  readonly anchor: HTMLElement | null;
  readonly title: Field | undefined;
  /** The field(s) holding the event's dates (one for the calendar, start and end for the timeline). */
  readonly dateFields: readonly Field[];
  /** It was just made: its card starts on its name. */
  readonly start?: boolean;
  readonly onClose: () => void;
}

/** An event or bar at a glance, changed without leaving the view: its name, its dates and its color; the rest is a press away. */
export function EventPopover({
  row,
  anchor,
  title,
  dateFields,
  start = false,
  onClose,
}: EventPopoverProps): React.JSX.Element {
  const ui = useDatabaseUI();
  const { t, dir, ctx, history, can, onOpenRow, announce, view, fields, focusItem } = ui;
  const editable = can("updateRow") && !ui.readOnly;
  const save = (field: Field, value: CellValue): void => {
    saveInView(history.updateRow(row, { [field.id]: value }));
  };
  const color = colorFieldOf(view, fields);
  const at = useFollowed(anchor, row.id);
  // The focus goes back to the element that was pressed; a new date has drawn the event as another one.
  const close = (): void => {
    onClose();
    if (anchor?.isConnected === false) requestAnimationFrame(() => focusItem(row.id));
  };
  const shown = [...dateFields, ...(color ? [color] : [])];
  return (
    <Panel anchor={at} dir={dir} label={t("database.calendar.edit")} onDismiss={close}>
      <div className="satrain-db-event satrain-db-page__in">
        <div className="satrain-db-event__bar">
          <IconButton
            icon="external-link"
            label={t("database.row.open")}
            onClick={() => {
              onClose();
              onOpenRow(row.id);
            }}
          />
          {can("deleteRow") && !ui.readOnly ? (
            <IconButton
              icon="trash"
              label={t("database.row.delete")}
              onClick={() => {
                onClose();
                saveInView(
                  history
                    .deleteRows([row])
                    .then(() => announce(t("database.row.deleted", { count: 1 }))),
                );
              }}
            />
          ) : null}
          <IconButton icon="x" label={t("common.close")} onClick={close} />
        </div>
        {title ? (
          <LongText
            className="satrain-db-event__title"
            value={cellText(title, cellOf(row, title, ctx), ctx)}
            label={t("database.calendar.title.field")}
            placeholder={t("database.board.cardTitle")}
            readOnly={!editable}
            start={start}
            onSave={(next) => save(title, next === "" ? null : next)}
            onDone={close}
          />
        ) : null}
        {shown.map((f) => (
          <Property key={f.id} row={row} field={f} onSave={save} />
        ))}
      </div>
    </Panel>
  );
}

/**
 * The element an event's card is attached to. A new date draws the event anew in another place: the card goes there with
 * it, and stays by the view's header when the event left what is shown.
 */
function useFollowed(anchor: HTMLElement | null, id: string): HTMLElement | null {
  const [at, setAt] = useState(anchor);
  const view = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    view.current ??= at?.closest<HTMLElement>(".satrain-db") ?? null;
    if (at?.isConnected !== false) return;
    const name = CSS.escape(id);
    const next = view.current?.querySelector<HTMLElement>(
      `[data-event="${name}"], [data-row="${name}"]`,
    );
    setAt(next ?? view.current?.querySelector<HTMLElement>(".satrain-db-cal-head") ?? null);
  });
  return at;
}
