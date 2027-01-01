import type { CellValue, Field, Row } from "../model.ts";
import { isWritable } from "../view/paste.ts";
import { saveInView } from "../view/saves.ts";
import type { DatabaseUI } from "./context.tsx";

const blank = (value: CellValue | undefined): boolean =>
  value === undefined ||
  value === null ||
  value === "" ||
  (Array.isArray(value) && value.length === 0);

/** Is the row completely empty (the only kind an inward drag of the "+" bar may remove)? */
export const rowIsBlank = (row: Row): boolean => Object.values(row.values).every(blank);

/** The values a copy of a row starts with: everything a person entered, nothing that is computed. */
export function duplicateValues(
  fields: readonly Field[],
  row: Row,
): Readonly<Record<string, CellValue>> {
  const values: Record<string, CellValue> = {};
  for (const f of fields) {
    const value = row.values[f.id];
    if (isWritable(f) && value !== undefined) values[f.id] = value;
  }
  return values;
}

/** What {@link useRowStructure} returns. */
export interface RowStructure {
  /** Rows at the end that are completely empty (a drag back removes up to that many). */
  readonly trailingEmpty: number;
  readonly addRows: (count: number) => void;
  readonly trimRows: (count: number) => void;
}

/**
 * The row-count edits the "+" bar shares across views: add several rows in ONE history step (one undo), remove the
 * EMPTY rows at the end (never a row with content). Every edit announces its outcome. One new row
 * starts being edited, several do not; `trimmable` is off for grouped views.
 */
export function useRowStructure(
  ui: DatabaseUI,
  rows: readonly Row[],
  trimmable: boolean,
): RowStructure {
  const { history, t, announce, starters, startRow, focusItem } = ui;
  let trailingEmpty = 0;
  if (trimmable)
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i];
      if (!row || !rowIsBlank(row)) break;
      trailingEmpty++;
    }
  return {
    trailingEmpty,
    addRows: (count) => {
      if (count === 1) {
        startRow();
        return;
      }
      saveInView(
        history
          .batch(async () => {
            const first = await history.createRow(starters);
            for (let k = 1; k < count; k++) await history.createRow(starters);
            return first;
          })
          .then((first) => {
            focusItem(first); // a mouse leaves the focus nowhere, and undo would do nothing
            announce(t("database.row.addedMany", { count }));
          }),
      );
    },
    trimRows: (count) => {
      const victims = rows.slice(rows.length - Math.min(count, trailingEmpty));
      if (victims.length === 0) {
        announce(t("database.row.trimBlocked"));
        return;
      }
      saveInView(
        history
          .deleteRows(victims)
          .then(() => announce(t("database.row.removedMany", { count: victims.length }))),
      );
    },
  };
}
