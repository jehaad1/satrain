import type { SatrainEditor } from "@satrain/core";
import { useEffect } from "react";

/**
 * Ask the browser to confirm leaving while changes are not yet acknowledged by the sync backend.
 * @example
 * ```tsx
 * import { useEditor, useUnsyncedGuard } from "@satrain/react";
 *
 * export function Guard() {
 *   useUnsyncedGuard(useEditor());
 *   return null;
 * }
 * ```
 */
export function useUnsyncedGuard(editor: SatrainEditor): void {
  useEffect(() => {
    const sync = editor.sync;
    if (!sync) return;
    const onBeforeUnload = (e: BeforeUnloadEvent): void => {
      if (sync.pending.getSnapshot() === 0) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [editor]);
}
