import { CLOSE_AFTER_META } from "../events/types.ts";
import { closeHistory, type Transaction } from "../kernel/index.ts";
import type { SatrainEditor } from "./types.ts";

/** The name under which a transaction asks for a new undo step (the history plugin keeps its key to itself). */
const closeKey = (): string => {
  let key = "";
  closeHistory({
    setMeta(name: string) {
      key = name;
      return this;
    },
  } as unknown as Transaction); // as-ok: only `setMeta` is called
  return key;
};

/**
 * Run several commands as one action of the person: one undo takes all of them back, and nothing that was typed before.
 * Only what happens before `fn` returns belongs to it (a file that is picked later is a step of its own).
 *
 * @example
 * asOneStep(editor, () => {
 *   editor.blocks.insert({ type: "paragraph" }, { after: id });
 *   editor.commands.insertTable({ rows: 3, cols: 3 });
 * });
 * @since 0.1.0
 */
export function asOneStep<T>(editor: SatrainEditor, fn: () => T): T {
  if (!editor.isMounted) return fn();
  const { view } = editor.tiptap;
  const { dispatch } = view;
  const key = closeKey();
  let begun = false;
  view.dispatch = (tr) => {
    if (begun) tr.setMeta(key, false).setMeta("appendedTransaction", view.state.tr);
    else if (tr.docChanged) closeHistory(tr);
    tr.setMeta(CLOSE_AFTER_META, false);
    if (tr.docChanged) begun = true;
    dispatch(tr);
  };
  try {
    return fn();
  } finally {
    view.dispatch = dispatch;
    // What comes next is a step of its own.
    if (begun) dispatch(closeHistory(view.state.tr).setMeta("addToHistory", false));
  }
}
