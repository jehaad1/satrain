import { type ComponentType, type RefObject, useEffect, useRef, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { lazyPart } from "../lazy/lazy-part.tsx";

/** Where the pointer is while the tools load, so that they come to the line it is on by then. */
export interface TableHover {
  readonly target: Element;
  readonly x: number;
  readonly y: number;
}

const TableGrips = lazyPart(
  (): Promise<ComponentType<{ hover: RefObject<TableHover | null> }>> =>
    import("./table-grips.tsx").then((m) => m.TableGrips),
);

/**
 * Loads the table grips the first time a table is touched (selection inside one, or the pointer over one), so
 * editors without tables: and the first paint of those with: never pay for them.
 */
export function TableGripsGate(): React.JSX.Element | null {
  const { editor, rootRef } = useEditorContext();
  const inTable = useEditorState(editor, (e) => e.selection.table() !== null, Object.is);
  const [seen, setSeen] = useState(false);
  const hover = useRef<TableHover | null>(null);
  useEffect(() => {
    const dom = rootRef.current;
    if (!dom) return;
    const move = (e: PointerEvent): void => {
      if (!(e.target instanceof Element)) return;
      hover.current =
        e.pointerType === "touch" ? null : { target: e.target, x: e.clientX, y: e.clientY };
      if (e.target.closest("table")) setSeen(true);
    };
    dom.addEventListener("pointermove", move);
    return () => dom.removeEventListener("pointermove", move);
  }, [rootRef]);
  if (!seen && !inTable) return null;
  return <TableGrips hover={hover} />;
}
