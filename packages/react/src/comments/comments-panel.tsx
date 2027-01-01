import type { SatrainEditor } from "@satrain/core";
import { useContext } from "react";
import { EditorContext } from "../context/editor-context.tsx";
import type { UserLookup } from "./thread-card.tsx";
import { ThreadList } from "./thread-list.tsx";

/** Props of {@link CommentsPanel}. */
export interface CommentsPanelProps {
  /** Defaults to the surrounding `<Editor>` / `<EditorProvider>`. */
  readonly editor?: SatrainEditor;
  /** Resolve author ids to names (default: show the id). */
  readonly users?: UserLookup;
  readonly className?: string;
  /** Accessible name of the landmark (default: "Comments"); make it unique when several panels share a page. */
  readonly label?: string;
}

/**
 * The comments sidebar: Open / Resolved / Orphaned tabs, threads with replies, click-through to the anchored text.
 * Clicking commented text in the document activates its thread (repeated clicks cycle overlapping threads).
 * @example
 * ```tsx
 * import { CommentsPanel, Editor } from "@satrain/react";
 *
 * export const Page = () => (
 *   <Editor preset="blocks" slots={{ footer: (editor) => <CommentsPanel editor={editor} /> }} />
 * );
 * ```
 */
export function CommentsPanel({
  editor: given,
  users,
  className,
  label,
}: CommentsPanelProps): React.JSX.Element | null {
  const ctx = useContext(EditorContext);
  const editor = given ?? ctx?.editor;
  if (!editor) throw new Error("CommentsPanel needs an `editor` prop or an <EditorProvider>.");
  return editor.comments.store ? (
    <ThreadList
      editor={editor}
      {...(users ? { users } : {})}
      {...(className ? { className } : {})}
      {...(label ? { landmark: label } : {})}
    />
  ) : null;
}
