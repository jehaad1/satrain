import { Icon, useEdgeDrag } from "@satrain/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SchemaOp } from "../../model.ts";
import { COLUMN } from "../../view/model.ts";
import { saveInView } from "../../view/saves.ts";
import { useDatabaseUI } from "../context.tsx";
import { blankField, FieldEditorDialog } from "../field-editor.tsx";
import { useCoarsePointer } from "../hooks.ts";
import { gridSizes } from "./layout.ts";

/**
 * The "+" after the last column header: a press asks for the name and the type of a new field, dragging outward adds
 * several text fields (live ghost), all in one schema update. What was added comes into sight. Dragging back does nothing: removing a field destroys data, so that stays a deliberate menu action.
 */
export function AddFieldHandle({
  fieldCount,
  at,
}: {
  readonly fieldCount: number;
  /** Where the last column ends (px from the start of the table). */
  readonly at: number;
}): React.JSX.Element {
  const { t, dir, adapter, databaseId, announce, fieldMap, addedField } = useDatabaseUI();
  const button = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState(false);
  const commit = useCallback(
    (_axis: "row" | "column", count: number) => {
      if (count < 1) return;
      if (count === 1) return setAsking(true);
      const stamp = Date.now().toString(36);
      const ops: SchemaOp[] = Array.from({ length: count }, (_, k) => ({
        op: "addField",
        field: blankField(
          `f${stamp}${k}`,
          t("database.field.defaultName", { n: fieldCount + k + 1 }),
          "text",
        ),
      }));
      addedField.current = `f${stamp}${count - 1}`;
      saveInView(
        adapter.updateSchema(databaseId, ops).then(() => {
          announce(t("database.field.addedMany", { count }));
        }),
      );
    },
    [adapter, databaseId, announce, fieldCount, t, addedField],
  );
  // What was added in another view is not looked for when the table comes back.
  useEffect(() => {
    addedField.current = null;
  }, [addedField]);
  useEffect(() => {
    if (addedField.current === null || !fieldMap.has(addedField.current)) return;
    addedField.current = null;
    // A new column is the last one.
    const area = button.current?.closest<HTMLElement>(".satrain-db-scroll");
    if (area) area.scrollLeft = dir === "rtl" ? -area.scrollWidth : area.scrollWidth;
  }, [fieldMap, addedField, dir]);
  const edge = useEdgeDrag({
    unit: () => COLUMN.default,
    spare: () => 0,
    rtl: dir === "rtl",
    onCommit: commit,
  });
  const coarse = useCoarsePointer();
  const ghost = edge.drag && edge.drag.count > 0 ? edge.drag.count : 0;
  return (
    <>
      <div role="columnheader" className="satrain-db-th-add-cell" style={{ insetInlineStart: at }}>
        <button
          ref={button}
          type="button"
          tabIndex={-1}
          className="satrain-db-th-add"
          aria-haspopup="dialog"
          aria-expanded={asking}
          aria-label={t("database.field.addHandle")}
          data-tip={t("database.field.addHandle")}
          onPointerDown={(e) => edge.start("column", e)}
          onClick={(e) => {
            if (e.detail === 0) commit("column", 1); // keyboard / assistive activation
          }}
        >
          <Icon name="plus" />
        </button>
      </div>
      {asking ? (
        <FieldEditorDialog
          fieldId="new"
          mode="edit"
          anchor={button.current}
          onClose={() => setAsking(false)}
        />
      ) : null}
      {ghost > 0 ? (
        <div
          className="satrain-db-ghost satrain-db-ghost--col"
          aria-hidden="true"
          style={{
            insetInlineStart: at,
            inlineSize: ghost * COLUMN.default,
            blockSize: gridSizes(coarse).header,
          }}
        />
      ) : null}
    </>
  );
}

/** Props of {@link AddRowHandle}. */
export interface AddRowHandleProps {
  readonly rowHeight: number;
  /** Rows at the end that are completely empty (a drag back removes up to that many). */
  readonly trailingEmpty: number;
  readonly onAdd: (count: number) => void;
  readonly onTrim: (count: number) => void;
}

/**
 * The bar under the rows: click adds one row, dragging down adds several (live ghost), dragging back up removes the
 * EMPTY rows at the end (never a row with content). One drag is one history step.
 */
export function AddRowHandle({
  rowHeight,
  trailingEmpty,
  onAdd,
  onTrim,
}: AddRowHandleProps): React.JSX.Element {
  const { t, dir } = useDatabaseUI();
  const commit = useCallback(
    (_axis: "row" | "column", count: number) => (count > 0 ? onAdd(count) : onTrim(-count)),
    [onAdd, onTrim],
  );
  const edge = useEdgeDrag({
    unit: () => rowHeight,
    spare: () => trailingEmpty,
    rtl: dir === "rtl",
    onCommit: commit,
  });
  const ghost = edge.drag && edge.drag.count > 0 ? edge.drag.count : 0;
  return (
    <>
      <button
        type="button"
        className="satrain-db-addrow"
        data-dragging={edge.drag ? "" : undefined}
        data-tip={t("database.row.addHandle")}
        onPointerDown={(e) => edge.start("row", e)}
        onClick={(e) => {
          if (e.detail === 0) onAdd(1);
        }}
      >
        <span>
          <Icon name="plus" /> {t("database.newRow")}
        </span>
      </button>
      {ghost > 0 ? (
        <div
          className="satrain-db-ghost"
          aria-hidden="true"
          style={{ blockSize: ghost * rowHeight }}
        />
      ) : null}
      {edge.drag && edge.drag.count < 0 ? (
        <div className="satrain-db-ghost" data-remove="" aria-hidden="true" />
      ) : null}
    </>
  );
}
