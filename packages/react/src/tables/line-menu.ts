import type { SatrainEditor } from "@satrain/core";
import { createElement } from "react";
import type { ColorChoices } from "../context/ui.ts";
import { tableElement } from "../geometry/table-grid.ts";
import { Icon } from "../ui/icon.tsx";
import type { MenuEntry } from "../ui/menu.tsx";
import { applyCellColor, cellColorEntry } from "./colors.ts";
import { addedAt, movedFrom, settleLines } from "./settle.ts";

/** Which way a line runs. */
export type Axis = "row" | "column";

/** What the line menu knows about the line it opens on. */
export interface LineMenuState {
  readonly axis: Axis;
  readonly index: number;
  /** How many lines the menu is about. */
  readonly picked: number;
  readonly count: number;
  readonly headerOn: boolean;
  readonly background: string | null;
  readonly colors: boolean;
  readonly reorder: boolean;
}

/** `mirror` for what shows a side: before and after change places where the text runs the other way. */
const icon = (name: Parameters<typeof Icon>[0]["name"], mirror = false): React.ReactNode =>
  createElement(Icon, { name, mirror });

const moveWord = (row: boolean, several: boolean, back: boolean) => {
  if (row) {
    if (several) return back ? "blockMenu.moveUp" : "blockMenu.moveDown";
    return back ? "table.moveRowUp" : "table.moveRowDown";
  }
  if (several) return back ? "table.moveBefore" : "table.moveAfter";
  return back ? "table.moveColumnBefore" : "table.moveColumnAfter";
};

/** Menu entries of a row or column handle (the same actions the toolbar and the keyboard have, plus color). */
export function lineMenuEntries(
  editor: SatrainEditor,
  s: LineMenuState,
  own?: ColorChoices,
): readonly MenuEntry[] {
  const t = editor.t;
  const row = s.axis === "row";
  const several = s.picked > 1;
  const out: MenuEntry[] = [];
  if (s.index === 0 && !several)
    out.push(
      {
        id: "header",
        label: t.t(row ? "table.headerRow" : "table.headerColumn"),
        icon: icon(row ? "header-row" : "header-column", !row),
        checked: s.headerOn,
      },
      { kind: "separator", id: "s-header" },
    );
  out.push(
    {
      id: "before",
      label: t.t(row ? "table.addRowAbove" : "table.addColumnBefore"),
      icon: icon(row ? "row-above" : "column-before", !row),
    },
    {
      id: "after",
      label: t.t(row ? "table.addRowBelow" : "table.addColumnAfter"),
      icon: icon(row ? "row-below" : "column-after", !row),
    },
    {
      id: "duplicate",
      label: t.t(
        several ? "blockMenu.duplicate" : row ? "table.duplicateRow" : "table.duplicateColumn",
      ),
      icon: icon("copy"),
    },
  );
  if (s.reorder && s.count > s.picked)
    out.push(
      { kind: "separator", id: "s-move" },
      ...(s.index > 0
        ? [
            {
              id: "moveBefore",
              label: t.t(moveWord(row, several, true)),
              icon: icon(row ? "arrow-up" : "arrow-left", !row),
            },
          ]
        : []),
      ...(s.index + s.picked < s.count
        ? [
            {
              id: "moveAfter",
              label: t.t(moveWord(row, several, false)),
              icon: icon(row ? "arrow-down" : "arrow-right", !row),
            },
          ]
        : []),
    );
  if (!row && !several)
    out.push(
      { kind: "separator", id: "s-sort" },
      { id: "sortAsc", label: t.t("table.sortAsc"), icon: icon("sort-asc") },
      { id: "sortDesc", label: t.t("table.sortDesc"), icon: icon("sort-desc") },
    );
  if (s.colors)
    out.push({ kind: "separator", id: "s-color" }, cellColorEntry(editor, s.background, own));
  out.push(
    { kind: "separator", id: "s-delete" },
    { id: "clear", label: t.t("table.clearCells"), icon: icon("eraser") },
    {
      id: "delete",
      label: t.t(row ? "table.deleteRows" : "table.deleteColumns", { count: s.picked }),
      icon: icon("trash"),
    },
  );
  return out;
}

/** Move `count` lines and let every line travel to its new place. */
export function moveLine(
  editor: SatrainEditor,
  tablePos: number,
  axis: Axis,
  index: number,
  to: number,
  count = 1,
): boolean {
  const table = tableElement(editor, tablePos);
  const settle = table ? settleLines(table, axis, movedFrom(index, to, count)) : null;
  if (!editor.commands.moveTableLine({ tablePos, axis, index, to, count })) return false;
  settle?.();
  return true;
}

/** Run something that adds `count` lines at `at`; the others make room and the new ones fade in. */
export function addLines(
  editor: SatrainEditor,
  tablePos: number,
  axis: Axis,
  at: number,
  run: () => boolean,
  count = 1,
): boolean {
  const table = tableElement(editor, tablePos);
  const settle = table ? settleLines(table, axis, addedAt(at, count)) : null;
  if (!run()) return false;
  settle?.();
  return true;
}

/** Run a menu choice on `count` lines: select them (a cell selection), apply the command, give the editor focus back. */
export function runLineChoice(
  editor: SatrainEditor,
  tablePos: number,
  axis: Axis,
  index: number,
  id: string,
  count = 1,
): void {
  const c = editor.commands;
  const row = axis === "row";
  const line = { tablePos, axis, index, count };
  c.selectTableLine(line);
  const insert = (at: number): boolean =>
    addLines(editor, tablePos, axis, at, () =>
      c.insertTableLines({ tablePos, axis, at, count: 1, caret: true }),
    );
  if (id === "before") insert(index);
  else if (id === "after") insert(index + count);
  else if (
    id === "duplicate" &&
    addLines(editor, tablePos, axis, index + count, () => c.duplicateTableLine(line), count)
  )
    c.selectTableLine({ ...line, index: index + count });
  else if (id === "moveBefore") moveLine(editor, tablePos, axis, index, index - 1, count);
  else if (id === "moveAfter") moveLine(editor, tablePos, axis, index, index + count, count);
  else if (id === "sortAsc" || id === "sortDesc")
    c.sortTable({ tablePos, column: index, direction: id === "sortDesc" ? "desc" : "asc" });
  else if (id === "header") row ? c.toggleHeaderRow() : c.toggleHeaderColumn();
  else if (id === "clear") c.clearTableCells();
  else if (id === "delete") row ? c.deleteRow() : c.deleteColumn();
  else applyCellColor(editor, id);
  editor.focus();
}
