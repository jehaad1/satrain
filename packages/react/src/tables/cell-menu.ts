import type { SatrainEditor, TableContext } from "@satrain/core";
import { createElement } from "react";
import type { ColorChoices } from "../context/ui.ts";
import { Icon } from "../ui/icon.tsx";
import type { MenuEntry } from "../ui/menu.tsx";
import { applyCellColor, cellColorEntry } from "./colors.ts";

type Align = "left" | "center" | "right";
// module-state-ok: immutable lookup
const ALIGNS = [
  ["left", "align-start", "table.alignLeft"],
  ["center", "align-center", "table.alignCenter"],
  ["right", "align-end", "table.alignRight"],
] as const;

const icon = (name: Parameters<typeof Icon>[0]["name"]): React.ReactNode =>
  createElement(Icon, { name });

/** The three alignments as menu entries; the one the cells have now carries the check. */
export function alignEntries(editor: SatrainEditor, now: Align | null): readonly MenuEntry[] {
  // Cells nobody aligned start where their text starts: the check is on nothing rather than on a guess.
  return ALIGNS.map(([value, name, label]) => ({
    id: `align:${value}`,
    label: editor.t.t(label),
    icon: icon(name),
    checked: now === value,
  }));
}

/** Entries of the menu of one cell (the handle at the end of the caret's cell). */
export function cellMenuEntries(
  editor: SatrainEditor,
  ctx: TableContext,
  own?: ColorChoices,
): readonly MenuEntry[] {
  const t = editor.t;
  return [
    ...(ctx.ui.colors
      ? [cellColorEntry(editor, ctx.background, own), { kind: "separator" as const, id: "s-color" }]
      : []),
    ...alignEntries(editor, ctx.align),
    { kind: "separator", id: "s-clear" },
    ...(ctx.canMerge ? [{ id: "merge", label: t.t("table.merge"), icon: icon("merge") }] : []),
    ...(ctx.canSplit ? [{ id: "split", label: t.t("table.split"), icon: icon("split") }] : []),
    { id: "clear", label: t.t("table.clearCells"), icon: icon("eraser") },
  ];
}

/** Run a choice of {@link cellMenuEntries} on the selected cells, or on the caret's cell. */
export function runCellChoice(editor: SatrainEditor, id: string): void {
  const c = editor.commands;
  if (id.startsWith("align:")) {
    const value = id.slice(6);
    // Choosing the alignment the cells already have takes it away again.
    c.setCellAttribute("align", editor.selection.table()?.align === value ? null : value);
  } else if (id === "merge") c.mergeCells();
  else if (id === "split") c.splitCell();
  else if (id === "clear") c.clearTableCells();
  else applyCellColor(editor, id);
  editor.focus();
}
