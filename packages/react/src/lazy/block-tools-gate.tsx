import { type ComponentProps, useEffect, useState } from "react";
import type { BlockTools } from "../blocks/block-tools.tsx";
import { useEditorContext } from "../context/editor-context.tsx";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { gate } from "./gate.tsx";

const Impl = gate<ComponentProps<typeof BlockTools>>(() =>
  import("../blocks/block-tools.tsx").then((m) => m.BlockTools),
);

/**
 * Always on, and tiny: the tools blocks carry themselves (language and copy on code, the sign of a callout) are fetched
 * when the pointer comes to code, the caret goes into it or a sign is pressed; that first press is not lost.
 */
export function BlockToolsGate(): React.JSX.Element | null {
  const { editor, rootRef } = useEditorContext();
  const [first, setFirst] = useState<Element | null>(null);
  const inCode = useEditorState(
    editor,
    (e) => e.activeState().blockType === "codeBlock",
    Object.is,
  );
  useEffect(() => {
    const root = rootRef.current;
    if (!root || first) return;
    const on = (e: Event): void => {
      const [target] = e.composedPath();
      const found =
        target instanceof Element &&
        target.closest(e.type === "click" ? ".satrain-callout__icon" : ".satrain-code");
      if (found) setFirst(found);
    };
    root.addEventListener("pointerover", on);
    root.addEventListener("click", on);
    return () => {
      root.removeEventListener("pointerover", on);
      root.removeEventListener("click", on);
    };
  }, [rootRef, first]);
  return first || inCode ? <Impl first={first} /> : null;
}
