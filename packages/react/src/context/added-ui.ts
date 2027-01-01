import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { EditorContext } from "./editor-context.tsx";
import type { EditorUI } from "./ui.ts";

/** The rows of both, and what else the first one says. */
function joined<T, R extends string>(
  a: { readonly add?: readonly T[]; readonly remove?: readonly R[] } | undefined,
  b: { readonly add?: readonly T[]; readonly remove?: readonly R[] } | undefined,
): { readonly add: readonly T[]; readonly remove: readonly R[] } {
  return {
    add: [...(a?.add ?? []), ...(b?.add ?? [])],
    remove: [...(a?.remove ?? []), ...(b?.remove ?? [])],
  };
}

/** What the host wrote, then what the parts inside the editor brought. The order of rows is the host's word. */
const merge = (a: EditorUI, b: EditorUI): EditorUI => ({
  slash: { ...b.slash, ...a.slash, ...joined(a.slash, b.slash) },
  blockMenu: joined(a.blockMenu, b.blockMenu),
  bubble: { ...b.bubble, ...a.bubble, add: joined(a.bubble, b.bubble).add },
  palette: { add: joined(a.palette, b.palette).add },
  colors: joined(a.colors, b.colors),
});

/** Add to the menus; what comes back takes it away again. */
export type AddUI = (part: EditorUI) => () => void;

/** The menus of the host together with what parts inside the editor add while they are there. */
export function useAddedUI(own: EditorUI | undefined): readonly [EditorUI | undefined, AddUI] {
  const [parts, setParts] = useState<readonly EditorUI[]>([]);
  const add = useCallback<AddUI>((part) => {
    setParts((now) => [...now, part]);
    return () => setParts((now) => now.filter((p) => p !== part));
  }, []);
  const all = useMemo(
    () => (parts.length === 0 ? own : parts.reduce<EditorUI>(merge, own ?? {})),
    [own, parts],
  );
  return [all, add];
}

/**
 * Rows in the `/` menu, the block menu and the command palette and buttons in the selection toolbar, for as long as the
 * component that brings them is inside the editor. Keep `ui` the same between renders (`useMemo`).
 *
 * @example
 * ```tsx
 * import { type EditorUI, useEditorUI } from "@satrain/react";
 *
 * const UI: EditorUI = {
 *   slash: { add: [{ id: "today", title: "Today", run: (e) => e.commands.insertText(new Date().toDateString()) }] },
 * };
 * export function Today() {
 *   useEditorUI(UI);
 *   return null;
 * }
 * ```
 * @since 0.1.0
 */
export function useEditorUI(ui: EditorUI): void {
  const addUI = useContext(EditorContext)?.addUI;
  useEffect(() => addUI?.(ui), [addUI, ui]);
}
