import type { SatrainEditor } from "@satrain/core";
import { useEffect, useState } from "react";
import { useEditorState } from "../hooks/use-editor-state.ts";

/**
 * `true` from the first typed letter until the pointer moves or the selection is several cells: tools that float over
 * the page have nothing to offer meanwhile, and what they cover may be what is being read.
 */
export function useTyping(editor: SatrainEditor): boolean {
  const [typing, setTyping] = useState(false);
  const cells = useEditorState(editor, (e) => e.selection.table()?.cellSelection === true);
  useEffect(() => {
    if (!editor.isMounted) return;
    const dom = editor.tiptap.view.dom;
    const doc = dom.ownerDocument;
    const onKey = (e: KeyboardEvent): void => {
      if ((e.key.length === 1 || e.key === "Backspace") && !e.ctrlKey && !e.metaKey && !e.altKey)
        setTyping(true);
    };
    const show = (): void => setTyping(false);
    dom.addEventListener("keydown", onKey);
    doc.addEventListener("pointermove", show);
    doc.addEventListener("pointerdown", show);
    return () => {
      dom.removeEventListener("keydown", onKey);
      doc.removeEventListener("pointermove", show);
      doc.removeEventListener("pointerdown", show);
    };
  }, [editor]);
  return typing && !cells;
}
