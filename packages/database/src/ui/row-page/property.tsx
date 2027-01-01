import { useRef, useState } from "react";
import type { CellValue, Field, Row } from "../../model.ts";
import { cellOf, cellText, isEmpty } from "../../values.ts";
import { isWritable } from "../../view/paste.ts";
import { CellEditor, opensPanel } from "../cell-editor.tsx";
import { CellView } from "../cell-view.tsx";
import { useDatabaseUI } from "../context.tsx";
import { FieldIcon } from "../field-icon.tsx";
import { RatingInput } from "../rating-input.tsx";
import { LongText } from "./long-text.tsx";

/** One property on a row's page: its name, and its value ready to be changed in place. */
export function Property({
  row,
  field,
  onSave,
}: {
  readonly row: Row;
  readonly field: Field;
  readonly onSave: (field: Field, value: CellValue) => void;
}): React.JSX.Element {
  const { ctx, t, users, can, readOnly } = useDatabaseUI();
  const value = cellOf(row, field, ctx);
  const canEdit = can("updateRow") && !readOnly && isWritable(field);
  const [editing, setEditing] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const open = useRef<HTMLButtonElement>(null);
  const done = (next: CellValue | undefined, back: boolean): void => {
    setEditing(false);
    if (next !== undefined) onSave(field, next);
    if (back) requestAnimationFrame(() => open.current?.focus());
  };
  let body: React.ReactNode;
  if (field.type === "text")
    body = (
      <LongText
        className="satrain-db-page__text"
        value={cellText(field, value, ctx)}
        label={field.name}
        placeholder={t("database.cell.empty")}
        readOnly={!canEdit}
        onSave={(next) => onSave(field, next === "" ? null : next)}
      />
    );
  else if (field.type === "rating" && canEdit)
    body = (
      <RatingInput
        value={typeof value === "number" ? value : 0}
        max={field.max ?? 5}
        label={field.name}
        onChange={(n) => onSave(field, n)}
      />
    );
  else {
    const picker = opensPanel(field);
    const input = (
      <CellEditor
        field={field}
        row={row}
        value={(row.values[field.id] ?? null) as CellValue}
        anchor={box.current}
        onCommit={(next, move) => done(next, move !== "stay" || picker)}
        onCancel={() => done(undefined, true)}
      />
    );
    body =
      editing && !picker ? (
        input
      ) : (
        <>
          {canEdit && field.type !== "checkbox" ? (
            <button
              ref={open}
              type="button"
              className="satrain-db-page__edit"
              aria-label={t("database.page.edit", { field: field.name })}
              onClick={() => setEditing(true)}
            />
          ) : null}
          {isEmpty(value) && field.type !== "checkbox" ? (
            <span className="satrain-db-page__none">{t("database.cell.empty")}</span>
          ) : (
            <CellView
              field={field}
              value={value}
              ctx={ctx}
              t={t}
              users={users}
              {...(canEdit && field.type === "checkbox"
                ? { onToggle: () => onSave(field, value !== true) }
                : {})}
            />
          )}
          {editing ? input : null}
        </>
      );
  }
  return (
    <div className="satrain-db-page__prop">
      <div className="satrain-db-page__name" data-tip={field.name}>
        <FieldIcon type={field.type} />
        <span dir="auto">{field.name}</span>
      </div>
      <div ref={box} className="satrain-db-page__value" data-type={field.type}>
        {body}
      </div>
    </div>
  );
}
