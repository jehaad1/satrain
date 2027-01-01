import type { EditorState } from "../../kernel/index.ts";
import { DuePlugin, dueScan, uiKey } from "./index.ts";
import type { DueRow } from "./rows.ts";

/**
 * The `@` menu's due rows for the words typed after it on a checklist item (a preview of what they mean, then quick
 * picks); `null` while the due chunk is on its way (`loadDue()`), or when the editor has no due dates.
 *
 * @example
 * dueMenuRows(editor.tiptap.state, "tue 5pm"); // [{ label: "Tuesday", detail: "Tue, Dec 8, 5:00 PM", … }]
 * @since 0.1.0
 */
export function dueMenuRows(state: EditorState, query: string): readonly DueRow[] | null {
  const plugin = uiKey.get(state);
  return plugin instanceof DuePlugin ? plugin.rows(query) : null;
}

/**
 * The date popover's tiles (Today, Tomorrow, Weekend, Next week, in that order), each on its own day, with its date
 * as `detail`;
 * `null` while the due chunk is on its way. The `@` menu keeps its own list (`dueMenuRows`).
 *
 * @example
 * dueQuickPicks(editor.tiptap.state)?.map((r) => r.id); // ["due-today", "due-tomorrow", "due-weekend", "due-nextWeek"]
 * @since 0.1.0
 */
export function dueQuickPicks(state: EditorState): readonly DueRow[] | null {
  const plugin = uiKey.get(state);
  return plugin instanceof DuePlugin ? plugin.rows(null) : null;
}

/**
 * Fetch the due chunk (the `@` menu's rows, the date popover's picks).
 *
 * @example
 * await loadDue();
 * @since 0.1.0
 */
export const loadDue = (): Promise<unknown> => dueScan.load();
