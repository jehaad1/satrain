import { type DueRow, dueMenuRows, loadDue, type SatrainEditor } from "@satrain/core";
import { useEffect, useMemo, useState } from "react";

/** Is the caret on a checklist item of an editor with due dates (the `@` menu offers due rows there)? */
export const dueHere = (editor: SatrainEditor): boolean =>
  editor.features.has("due") &&
  editor.isMounted &&
  editor.tiptap.state.selection.$from.node(-1)?.type.name === "taskItem";

/**
 * The `@` menu's due rows on a checklist item: the preview of the typed words, then quick picks (the due chunk's work;
 * `null` while it loads, then the menu draws again).
 */
export function useDueRows(
  editor: SatrainEditor,
  query: string,
  active: boolean,
): readonly DueRow[] | null {
  const [ready, setReady] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `ready` (the chunk's arrival) draws the rows again
  const rows = useMemo(
    () => (active ? dueMenuRows(editor.tiptap.state, query) : null),
    [active, editor, editor.t, query, ready],
  );
  const waiting = active && rows === null;
  useEffect(() => {
    if (!waiting) return;
    let live = true;
    loadDue().then(
      () => {
        if (live) setReady((n) => n + 1);
      },
      () => undefined, // offline: the menu offers people and pages only
    );
    return () => {
      live = false;
    };
  }, [waiting]);
  return rows;
}
