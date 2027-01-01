import type { SatrainEditor } from "@satrain/core";

/** What the touch toolbar shows items for. */
export type MobileContext = "text" | "selection" | "table" | "whole";

/** The context for the current selection: a text range, a table cell (or several), a thing selected as a whole (a picture, a line), or a plain caret. */
export function mobileContext(
  editor: SatrainEditor,
  range: { readonly empty: boolean },
): MobileContext {
  if ("node" in editor.tiptap.state.selection) return "whole";
  const table = editor.selection.table();
  if (table && (range.empty || table.cellSelection)) return "table";
  return range.empty ? "text" : "selection";
}
