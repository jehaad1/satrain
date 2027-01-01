import { useEditorContext } from "../context/editor-context.tsx";
import { lazyPart } from "../lazy/lazy-part.tsx";
import { isOnBlock, useThreads } from "./use-comments.ts";

const Signs = lazyPart(() => import("./late.ts").then((m) => m.BlockThreads));

/** The signs at blocks with comments; their code loads with the first such comment. */
export function BlockThreadsGate(): React.JSX.Element | null {
  const { editor } = useEditorContext();
  if (!useThreads(editor).some(isOnBlock)) return null;
  return <Signs />;
}
