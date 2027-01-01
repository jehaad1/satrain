import { useEffect } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { whenIdle } from "../hooks/when-idle.ts";
import { attachTableResize } from "./table-resize.ts";

/** Direction-aware column resizing: pointer drag on a border, `Alt+←/→` (`table-resize.ts`). */
export function TableResize(): null {
  const { editor, rootRef, portalHost } = useEditorContext();
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return attachTableResize(editor);
    const host = (): HTMLElement => portalHost(root).element;
    const doc = root.ownerDocument;
    const detach = attachTableResize(editor, doc, host);
    // The place of everything that floats is made in a quiet moment. Made at once, it had the browser work out the styles
    // of the whole page before its first frame, once more than the frame itself needs.
    const cancel = whenIdle(doc.defaultView ?? window, host);
    return () => {
      cancel();
      detach();
    };
  }, [editor, rootRef, portalHost]);
  return null;
}
