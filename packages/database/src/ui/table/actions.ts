import { useCallback, useRef, useState } from "react";
import { parseCsv } from "../../csv.ts";
import type { Field, Row } from "../../model.ts";
import { type CellRange, type RowPatches, tileOver } from "../../view/cell-range.ts";
import { CELLS_MIME, type CopiedCells, packCells } from "../../view/clipboard.ts";
import {
  chunk,
  planCells,
  planPaste,
  rowsToTsv,
  tsvToHtml,
  withCopiedOptions,
  withNewOptions,
} from "../../view/paste.ts";
import type { DatabaseUI } from "../context.tsx";
import { duplicateValues } from "../row-structure.ts";

/** Row-level operations of the grid (menu actions, copy, paste, delete) as plain async functions. */
export function useRowActions(
  ui: DatabaseUI,
  fields: readonly Field[],
  dataRows: readonly Row[],
): {
  readonly duplicate: (rows: readonly Row[]) => Promise<void>;
  readonly remove: (rows: readonly Row[]) => Promise<void>;
  /**
   * Put the picked rows (with their header), or the selected cells, on the clipboard: as text and as a table for other
   * programs, and with their exact values for a paste in the editor.
   */
  readonly copyTo: (clipboard: DataTransfer, rows: readonly Row[], range: CellRange) => void;
  /** Write many rows as one undo step. */
  readonly write: (patches: RowPatches) => Promise<void>;
  /** Paste over the selected cells; resolves to the cells that were written. */
  readonly paste: (from: string | CopiedCells, range: CellRange) => Promise<CellRange | null>;
  readonly pasting: { readonly done: number; readonly total: number } | null;
  readonly cancelPaste: () => void;
} {
  const { history, ctx, announce, t, tell, can, adapter, databaseId } = ui;
  const [pasting, setPasting] = useState<{ done: number; total: number } | null>(null);
  const cancelled = useRef(false);

  const duplicate = useCallback(
    async (rows: readonly Row[]) => {
      const last = rows.at(-1);
      if (!last) return;
      await history.batch(async () => {
        let after = last.id;
        for (const row of rows) {
          after = await history.createRow(duplicateValues(ui.fields, row), { after });
        }
      });
      announce(t("database.row.added"));
    },
    [history, ui.fields, announce, t],
  );
  const remove = useCallback(
    async (rows: readonly Row[]) => {
      if (rows.length === 0) return;
      await history.deleteRows(rows);
      announce(t("database.row.deleted", { count: rows.length }));
    },
    [history, announce, t],
  );
  const copyTo = useCallback(
    (clipboard: DataTransfer, rows: readonly Row[], range: CellRange) => {
      const whole = rows.length > 0;
      const shown = whole ? fields : fields.slice(range.left, range.right + 1);
      const taken = whole ? rows : dataRows.slice(range.top, range.bottom + 1);
      const text = rowsToTsv(shown, taken, ctx, whole);
      clipboard.setData("text/plain", text);
      clipboard.setData("text/html", tsvToHtml(text));
      clipboard.setData(CELLS_MIME, packCells(shown, taken, ctx, whole));
    },
    [fields, ctx, dataRows],
  );
  const write = useCallback(
    async (patches: RowPatches) => {
      if (patches.length === 0) return;
      await history.batch(async () => {
        for (const { row, patch } of patches) await history.updateRow(row, patch);
      });
    },
    [history],
  );
  const paste = useCallback(
    async (from: string | CopiedCells, at: CellRange) => {
      const exact = typeof from === "string" ? null : from;
      const range = exact?.whole ? { ...at, left: 0, right: 0 } : at;
      const texts =
        typeof from !== "string"
          ? []
          : /[\t\n\r]/.test(from)
            ? parseCsv(from, "\t").rows
            : [[from]];
      // A choice that is not in the list yet joins it: nothing that was pasted is dropped.
      const targets = fields.slice(range.left);
      const grown = !can("editSchema")
        ? []
        : exact
          ? withCopiedOptions(targets, exact, ctx)
          : withNewOptions(targets, texts, ctx);
      const known = fields.map((f) => grown.find((g) => g.id === f.id) ?? f);
      const cells = exact ? tileOver(exact.rows, range, null) : tileOver(texts, range, "");
      const plan = exact
        ? planCells(
            known,
            dataRows,
            exact.fields,
            tileOver(exact.rows, range, null),
            range.top,
            range.left,
            ctx,
          )
        : planPaste(known, dataRows, tileOver(texts, range, ""), range.top, range.left, ctx);
      const total = plan.updates.length + plan.creates.length;
      if (plan.unread > 0) tell(t("database.unread", { count: plan.unread }));
      if (total === 0) return null;
      if (grown.length > 0)
        await adapter.updateSchema(
          databaseId,
          grown.map((field) => ({ op: "updateField", field })),
        );
      cancelled.current = false;
      let done = 0;
      await history.batch(async () => {
        for (const u of plan.updates) {
          const row = dataRows.find((r) => r.id === u.rowId);
          if (row) await history.updateRow(row, u.patch);
          done++;
        }
        for (const group of chunk(plan.creates, 100)) {
          if (cancelled.current) break;
          if (total > 100) setPasting({ done, total });
          for (const values of group) {
            await history.createRow(values);
            done++;
          }
        }
      });
      setPasting(null);
      announce(t("database.row.pasted", { count: done }));
      const wide = Math.max(1, ...cells.map((l) => l.length));
      return {
        top: range.top,
        left: range.left,
        bottom: range.top + cells.length - 1,
        right: Math.min(fields.length, range.left + wide) - 1,
      };
    },
    [fields, dataRows, ctx, history, announce, t, tell, can, adapter, databaseId],
  );
  return {
    duplicate,
    remove,
    copyTo,
    write,
    paste,
    pasting,
    cancelPaste: () => (cancelled.current = true),
  };
}
