import { type EditorState, Selection, Slice, type Transaction } from "../kernel/index.ts";

/** Where the first part of a selection starts, as it is read. */
export const firstOf = (selection: Selection): number =>
  Math.min(...selection.ranges.map((r) => r.$from.pos));

/**
 * Put `text` in the place of what is selected. A selection of several parts (cells) is emptied, and the words stand in
 * the first part as it is read, however the range was drawn. The last step is in that part: what is typed next follows
 * it there, so one undo takes the word and the emptying back.
 */
export function writeOver(state: EditorState, text = ""): Transaction {
  const { tr } = state;
  const parts = [...state.selection.ranges].sort((a, b) => b.$from.pos - a.$from.pos);
  // The last part first: no place moves before its turn.
  for (const { $from, $to } of parts) tr.replace($from.pos, $to.pos, Slice.empty);
  tr.setSelection(Selection.near(tr.doc.resolve(firstOf(state.selection)), 1));
  return text ? tr.insertText(text) : tr;
}
