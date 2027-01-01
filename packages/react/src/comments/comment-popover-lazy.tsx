import { useEffect, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { HeldKeys } from "../lazy/held-keys.tsx";
import { lazyPart } from "../lazy/lazy-part.tsx";
import type { CommentTarget } from "./comment-popover.tsx";

const Popover = lazyPart(() => import("./late.ts").then((m) => m.CommentComposerPopover));

/**
 * The floating composer for "comment on the selection". Its chunk loads with the first request, which is handed over:
 * the event that asked for it is gone by the time the chunk has arrived.
 */
export function CommentComposerPopoverGate(): React.JSX.Element | null {
  const { editor } = useEditorContext();
  const [last, setLast] = useState<CommentTarget | null>(null);
  useEffect(() => editor.on("commentRequest", (e) => setLast({ ...e })), [editor]);
  if (!last) return null;
  return <Popover waiting={<HeldKeys wants={{ key: () => true, focus: true }} />} initial={last} />;
}
