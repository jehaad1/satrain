import { useEditorContext } from "../context/editor-context.tsx";
import { lazyPart } from "../lazy/lazy-part.tsx";
import { useHasPanel } from "./panels.ts";
import { useThreads } from "./use-comments.ts";

const Button = lazyPart(() => import("./late.ts").then((m) => m.CommentsButton));

/**
 * How many threads are open, and with a press the list of all of them, the resolved ones too. It is there once somebody
 * has commented (its code loads then), and only while the page does not show a `<CommentsPanel>`. `<Editor>` has it
 * above the text.
 * @example
 * ```tsx
 * import { CommentsButton } from "@satrain/react";
 *
 * export const Header = () => <header><CommentsButton /></header>;
 * ```
 */
export function CommentsButtonGate(): React.JSX.Element | null {
  const { editor } = useEditorContext();
  const some = useThreads(editor).length > 0;
  const listed = useHasPanel(editor);
  if (!some || listed) return null;
  return <Button />;
}
