import { useEditorContext } from "@satrain/react";
import { type ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Its children at the end of the editor's own toolbar, when there is one and it has no AI button yet: the assistant is
 * written as a child of `<Editor>`, far from the toolbar it belongs to.
 */
export function ToolbarPlace({ children }: { readonly children: ReactNode }): React.ReactNode {
  const { rootRef } = useEditorContext();
  const [bar, setBar] = useState<Element | null>(null);
  useEffect(() => {
    const frame = rootRef.current?.querySelector(":scope > .satrain-editor");
    if (!frame) return;
    // The toolbar comes and goes with the `toolbar` option, a mouse beside a tablet, another preset.
    const look = (): void => {
      const now = frame.querySelector(":scope > .satrain-toolbar");
      setBar((was) => {
        if (now === was) return was;
        return now?.querySelector(".satrain-ai-button") ? null : now;
      });
    };
    look();
    const watch = new MutationObserver(look);
    watch.observe(frame, { childList: true });
    return () => watch.disconnect();
  }, [rootRef]);
  return bar ? createPortal(children, bar) : null;
}
