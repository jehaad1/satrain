import type { ComponentType } from "react";
import { useEditor } from "../context/editor-context.tsx";
import { useEditorState } from "../hooks/use-editor-state.ts";
import type { ToolbarProps } from "../ui/toolbar.tsx";
import { gate } from "./gate.tsx";

function ToolbarSpace({ items, children }: ToolbarProps): React.JSX.Element | null {
  const editor = useEditor();
  const hasComment = !items || items.includes("comment");
  const hidden = useEditorState(
    editor,
    (e) => e.mode === "commentOnly" && !(hasComment && e.comments.canComment()),
  );
  if (hidden && !children) return null;
  return (
    <div className="satrain-toolbar" aria-hidden="true">
      <span className="satrain-btn" />
    </div>
  );
}

/** Reserve the height of the fixed toolbar while its code loads. */
export const ToolbarGate: ComponentType<ToolbarProps> = gate(
  () => import("../ui/toolbar.tsx").then((m) => m.Toolbar),
  ToolbarSpace,
);
