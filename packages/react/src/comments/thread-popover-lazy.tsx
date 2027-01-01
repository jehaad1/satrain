import type { EventMap } from "@satrain/core";
import { useEffect, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { HeldKeys } from "../lazy/held-keys.tsx";
import { lazyPart } from "../lazy/lazy-part.tsx";
import { hasPanel } from "./panels.ts";

const Popover = lazyPart(() => import("./late.ts").then((m) => m.ThreadPopover));

/** What was pressed: the threads at a place in the text. */
export type ThreadsAt = EventMap["commentClick"];

/**
 * The thread beside the words it is about, when no panel lists it. Its code loads with the first press on commented
 * words, which is handed over.
 */
export function ThreadPopoverGate(): React.JSX.Element | null {
  const { editor } = useEditorContext();
  const [last, setLast] = useState<ThreadsAt | null>(null);
  useEffect(
    () =>
      editor.on("commentClick", (at) => {
        if (!hasPanel(editor)) setLast({ ...at });
      }),
    [editor],
  );
  if (!last) return null;
  return (
    <Popover
      waiting={last.focus ? <HeldKeys wants={{ key: () => true, focus: true }} /> : null}
      initial={last}
    />
  );
}
