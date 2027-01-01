import type { ActiveState, SatrainEditor } from "@satrain/core";
import { useCallback, useRef, useSyncExternalStore } from "react";
import { useEditor } from "../context/editor-context.tsx";

/** Shallow structural equality for small selector results (arrays of primitives, flat objects). */
export function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) =>
    shallowEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
  );
}

/**
 * Fine-grained subscription: re-renders only when `selector(editor)` changes (per `isEqual`),
 * not on every transaction. The selector runs once per transaction, and again when it is another function (written in
 * the component, that is each render), so it may close over props and state.
 * @example
 * ```tsx
 * import { useEditor, useEditorState } from "@satrain/react";
 *
 * export function Words() {
 *   const words = useEditorState(useEditor(), (editor) => editor.stats().words);
 *   return <span>{words}</span>;
 * }
 * ```
 */
export function useEditorState<T>(
  editor: SatrainEditor,
  selector: (editor: SatrainEditor) => T,
  isEqual: (a: T, b: T) => boolean = shallowEqual,
): T {
  const cache = useRef<{ revision: number; selector: unknown; value: T } | null>(null);
  const subscribe = useCallback((cb: () => void) => editor.subscribe(cb), [editor]);
  const getSnapshot = (): T => {
    const cached = cache.current;
    // The selector counts too: a menu that opens changes the component's state and no revision (EC-OVL-22).
    if (cached && cached.revision === editor.revision && cached.selector === selector) {
      return cached.value;
    }
    const next = selector(editor);
    const value = cached && isEqual(cached.value, next) ? cached.value : next;
    cache.current = { revision: editor.revision, selector, value };
    return value;
  };
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * Selection-derived toolbar state (marks, block type, undo/redo…).
 * @example
 * ```tsx
 * import { useActiveState } from "@satrain/react";
 *
 * export const BoldMark = () => <span>{useActiveState().marks.includes("bold") ? "Bold" : ""}</span>;
 * ```
 */
export function useActiveState(): ActiveState {
  const editor = useEditor();
  return useEditorState(editor, (e) => e.activeState());
}

/**
 * Whether the editing surface has focus.
 * @example
 * ```tsx
 * import { useFocused } from "@satrain/react";
 *
 * export const Hint = () => (useFocused() ? <span>Press / for blocks</span> : null);
 * ```
 */
export function useFocused(): boolean {
  const editor = useEditor();
  return useEditorState(editor, (e) => e.isFocused, Object.is);
}
