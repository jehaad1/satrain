import type { SatrainEditor } from "@satrain/core";
import { useCallback } from "react";
import { formatShortcut, matchesShortcut } from "./shortcut.ts";

/** A shortcut of the interface (not of a feature): what it is called and what it is bound to at first. */
export interface UiShortcut {
  readonly id: string;
  readonly keys: readonly string[];
  readonly description: string;
}

/**
 * List a shortcut of the interface with the editor's others, so it shows in the shortcuts dialog and can be changed or
 * turned off by its id like them. Repeating it changes nothing.
 */
export function declareShortcut(editor: SatrainEditor, shortcut: UiShortcut): void {
  const { id, keys, description } = shortcut;
  if (editor.keymap.original(id)) return;
  editor.keymap.add({ id, keys, description, stage: 6, source: id.slice(0, id.indexOf(".")) });
}

/**
 * Does this key press belong to the shortcut `id` now? Reads the registry, so changed keys work at once.
 * @example
 * ```tsx
 * import { pressedShortcut, useEditor } from "@satrain/react";
 *
 * export function Panel() {
 *   const editor = useEditor();
 *   return <div onKeyDown={(e) => pressedShortcut(editor, "ui.find", e) && e.preventDefault()} />;
 * }
 * ```
 */
export function pressedShortcut(
  editor: SatrainEditor,
  id: string,
  event: Parameters<typeof matchesShortcut>[0],
): boolean {
  const { isMac } = editor.keymap;
  return editor.keymap.get(id)?.keys.some((key) => matchesShortcut(event, key, isMac)) ?? false;
}

/** The hint for a button whose shortcut is `key` at first: what it is now, or `undefined` when it is turned off. */
export function shortcutHint(editor: SatrainEditor, key: string | undefined): string | undefined {
  const now = key === undefined ? null : editor.keymap.current(key);
  return now === null ? undefined : formatShortcut(now, editor.keymap.isMac);
}

/** {@link declareShortcut} and {@link pressedShortcut} for a component. `null` = this editor does not have it. */
export function useUiShortcut(
  editor: SatrainEditor,
  id: string,
  key: string | null,
  description: string,
): (event: Parameters<typeof matchesShortcut>[0]) => boolean {
  if (key !== null) declareShortcut(editor, { id, keys: [key], description });
  return useCallback((event) => pressedShortcut(editor, id, event), [editor, id]);
}
