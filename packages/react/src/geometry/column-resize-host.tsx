import { useEffect } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { attachColumnResize } from "./column-resize.ts";

/** The line between two columns: drag it to share the room, press it twice for equal shares (`column-resize.ts`). */
export function ColumnResize(): null {
  const { editor, rootRef, portalHost } = useEditorContext();
  useEffect(() => {
    const root = rootRef.current;
    return root ? attachColumnResize(editor, root, () => portalHost(root).element) : undefined;
  }, [editor, rootRef, portalHost]);
  return null;
}
