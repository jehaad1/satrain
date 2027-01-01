import type { NestedDocumentStore } from "@satrain/core";
import { type ComponentType, useSyncExternalStore } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { lazyPart } from "../lazy/lazy-part.tsx";
import type { ChildEditor, NestedFrames } from "./islands.tsx";

interface IslandsProps {
  readonly Child: ChildEditor;
  readonly store?: NestedDocumentStore | undefined;
  readonly frames?: NestedFrames | undefined;
  readonly maxLive?: number | undefined;
}

const IslandsImpl = lazyPart(
  (): Promise<ComponentType<IslandsProps>> => import("./islands.tsx").then((m) => m.Islands),
);

/**
 * Loads the nested-editor layer the first time an island or nested block is rendered, so documents without any (the
 * common case) never download it.
 */
export function IslandsGate(props: IslandsProps): React.JSX.Element | null {
  const { editor } = useEditorContext();
  const any = useSyncExternalStore(
    (cb) => editor.islands.subscribe(cb),
    () => editor.islands.list().length > 0,
    () => false,
  );
  if (!any) return null;
  return <IslandsImpl {...props} />;
}
